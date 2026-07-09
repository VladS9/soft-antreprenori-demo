# Profitabilitate pe proiect — Plan de implementare

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Facturile emise și cheltuielile se pun pe proiecte (nume liber cu autocomplete), iar pagina `/proiecte` arată per proiect: venituri, cheltuieli, profit, marjă — cu cheltuieli adăugate manual sau pre-completate din XML e-Factura.

**Architecture:** Logica de stocare atomică se extrage în `lib/server/stocare.ts` generic (schema Zod + cale ca parametri); `facturi-stocate.ts` devine subțire peste el și primește câmpul `proiect`, iar `cheltuieli-stocate.ts` (nou) stochează `date/cheltuieli.json`. Agregarea e pură (`lib/proiecte.ts`), pe client, ca la cash-flow. API nou: `GET/POST/DELETE /api/cheltuieli`, `POST /api/cheltuieli/parseaza` (folosește `parseazaEFactura` existent, NU salvează), `GET /api/proiecte` (autocomplete).

**Tech Stack:** Next.js 16.2.10 (App Router), React 19, Zod 4, Vitest 4, node:fs. Zero dependențe noi.

## Global Constraints

- TDD obligatoriu: test roșu întâi, apoi implementare (CLAUDE.md).
- Tot codul, identificatorii, mesajele de commit și textele UI în **română**.
- Spec de referință: `docs/superpowers/specs/2026-07-09-profitabilitate-proiecte-design.md`.
- Next.js 16 diferă de versiunile vechi — la nelămuriri citește `node_modules/next/dist/docs/` (AGENTS.md).
- Rulare teste: `npx vitest run`. Nicio dependență nouă.
- Bani rotunjiți la 2 zecimale cu `Math.round(n * 100) / 100`.
- **Banii pe proiect sunt fără TVA**: venit = `totalFaraTVA`, cheltuiala = sumă fără TVA.
- Validare la trust boundary: dată ISO = `z.iso.date()` (Zod 4), sume strict pozitive, string-uri nevide.
- Fișier corupt → eroare explicită, nu se suprascrie niciodată; fișier lipsă → listă goală.
- `date/` e în `.gitignore` — nu commitezi nimic din el.

---

### Task 1: Stocare generică + câmp `proiect` pe factură

**Files:**
- Create: `lib/server/stocare.ts`
- Modify: `lib/types.ts` (câmp în `FacturaEmisaSchema`)
- Modify: `lib/server/facturi-stocate.ts` (refactor peste stocare.ts + parametrul `proiect`)
- Modify: `lib/cash-flow.test.ts` (helper-ul `factura()` primește `proiect: null` — altfel pică typecheck-ul la build)
- Test: `lib/server/stocare.test.ts` (nou) + completări în `lib/server/facturi-stocate.test.ts`

**Interfaces:**
- Consumes: `FacturaEmisaSchema`, `FacturaExtrasa` din `lib/types.ts` (există).
- Produces:
  - `citesteColectie<T>(cale: string, schema: ZodType<T[]>): T[]` și `scrieColectie(cale: string, elemente: unknown[]): void` — în `lib/server/stocare.ts`
  - `FacturaEmisa` primește `proiect: string | null` (Zod: `z.string().nullable().default(null)` — înregistrările vechi fără câmp trec validarea cu `null`)
  - `salveazaFactura(f: FacturaExtrasa, proiect: string | null = null): FacturaEmisa` — parametrul are default, apelurile existente compilează neschimbate
  - API-ul public al `facturi-stocate` rămâne în rest identic (`citesteFacturi`, `marcheazaIncasata`, `FacturaInexistenta`, env `CALE_FACTURI`)

- [ ] **Step 1: Scrie testele care pică**

```ts
// lib/server/stocare.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { citesteColectie, scrieColectie } from './stocare';

const SchemaTest = z.array(z.object({ nume: z.string() }));

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'stocare-test-'));
  cale = join(dosar, 'colectie.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
});

describe('citesteColectie', () => {
  it('fișier inexistent → listă goală', () => {
    expect(citesteColectie(cale, SchemaTest)).toEqual([]);
  });

  it('JSON invalid → eroare explicită care numește calea', () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    expect(() => citesteColectie(cale, SchemaTest)).toThrow(cale);
  });

  it('structură neașteptată → eroare explicită', () => {
    writeFileSync(cale, JSON.stringify([{ altceva: 1 }]), 'utf-8');
    expect(() => citesteColectie(cale, SchemaTest)).toThrow(/structur/i);
  });
});

describe('scrieColectie', () => {
  it('round-trip prin citesteColectie', () => {
    scrieColectie(cale, [{ nume: 'a' }, { nume: 'b' }]);
    expect(citesteColectie(cale, SchemaTest)).toEqual([{ nume: 'a' }, { nume: 'b' }]);
  });

  it('creează directorul dacă lipsește', () => {
    const adanc = join(dosar, 'sub', 'dosar', 'colectie.json');
    scrieColectie(adanc, [{ nume: 'a' }]);
    expect(JSON.parse(readFileSync(adanc, 'utf-8'))).toEqual([{ nume: 'a' }]);
  });
});
```

Și în `lib/server/facturi-stocate.test.ts`, adaugă în `describe('salveazaFactura')`:

```ts
  it('fără proiect → proiect null', () => {
    expect(salveazaFactura(facturaTest).proiect).toBeNull();
  });

  it('cu proiect → proiectul salvat și citit înapoi', () => {
    salveazaFactura(facturaTest, 'Amenajare Popescu');
    expect(citesteFacturi()[0].proiect).toBe('Amenajare Popescu');
  });

  it('facturi vechi fără câmpul proiect se citesc cu proiect null', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].proiect; // simulează o înregistrare dinainte de acest câmp
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({ ...emisa, proiect: null });
  });
```

(`readFileSync` e deja importat în fișier; `writeFileSync` la fel.)

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/stocare.test.ts lib/server/facturi-stocate.test.ts`
Expected: FAIL — `./stocare` nu există; testele noi din facturi-stocate pică (proiect inexistent pe tip / TypeError).

- [ ] **Step 3: Implementează**

```ts
// lib/server/stocare.ts
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ZodType } from 'zod';

export function citesteColectie<T>(cale: string, schema: ZodType<T[]>): T[] {
  if (!existsSync(cale)) return [];
  let parsat: unknown;
  try {
    parsat = JSON.parse(readFileSync(cale, 'utf-8'));
  } catch {
    throw new Error(`Fișierul (${cale}) e corupt (JSON invalid). Nu îl suprascriu — verifică-l manual.`);
  }
  const rezultat = schema.safeParse(parsat);
  if (!rezultat.success) {
    throw new Error(`Fișierul (${cale}) are structură neașteptată. Nu îl suprascriu — verifică-l manual.`);
  }
  return rezultat.data;
}

// Scriere atomică: temp + rename, ca o cădere la mijloc să nu lase fișierul pe jumătate scris.
export function scrieColectie(cale: string, elemente: unknown[]): void {
  mkdirSync(dirname(cale), { recursive: true });
  const temp = `${cale}.tmp`;
  writeFileSync(temp, JSON.stringify(elemente, null, 2), 'utf-8');
  renameSync(temp, cale);
}
```

În `lib/types.ts`, în `FacturaEmisaSchema`:

```ts
export const FacturaEmisaSchema = FacturaExtrasaSchema.extend({
  id: z.string(),
  dataIncasarii: z.string().nullable(),
  proiect: z.string().nullable().default(null),
});
```

`lib/server/facturi-stocate.ts` devine, integral:

```ts
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { FacturaEmisaSchema, type FacturaEmisa, type FacturaExtrasa } from '../types';
import { citesteColectie, scrieColectie } from './stocare';

export class FacturaInexistenta extends Error {}

const SchemaFacturi = z.array(FacturaEmisaSchema);

function caleFisier(): string {
  return process.env.CALE_FACTURI ?? 'date/facturi.json';
}

export function citesteFacturi(): FacturaEmisa[] {
  return citesteColectie(caleFisier(), SchemaFacturi);
}

export function salveazaFactura(f: FacturaExtrasa, proiect: string | null = null): FacturaEmisa {
  const facturi = citesteFacturi(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const emisa: FacturaEmisa = { ...f, id: randomUUID(), dataIncasarii: null, proiect };
  facturi.push(emisa);
  scrieColectie(caleFisier(), facturi);
  return emisa;
}

export function marcheazaIncasata(id: string, dataIncasarii: string | null): FacturaEmisa {
  const facturi = citesteFacturi();
  const factura = facturi.find((f) => f.id === id);
  if (!factura) throw new FacturaInexistenta(`Nu există factură cu id-ul ${id}`);
  factura.dataIncasarii = dataIncasarii;
  scrieColectie(caleFisier(), facturi);
  return factura;
}
```

În `lib/cash-flow.test.ts`, în helper-ul `factura()`, adaugă câmpul lângă `dataIncasarii: null`:

```ts
    proiect: null,
```

- [ ] **Step 4: Rulează toată suita + typecheck — trebuie să treacă**

Run: `npx vitest run && npx tsc --noEmit`
Expected: toate testele PASS (inclusiv cele vechi din facturi-stocate — mesajele de eroare generice păstrează cuvintele „corupt"/„structură"), typecheck curat.

- [ ] **Step 5: Commit**

```bash
git add lib/server/stocare.ts lib/server/stocare.test.ts lib/server/facturi-stocate.ts lib/server/facturi-stocate.test.ts lib/types.ts lib/cash-flow.test.ts
git commit -m "Stocare generică de colecții + câmp proiect pe facturile emise"
```

---

### Task 2: Model + stocare cheltuieli

**Files:**
- Modify: `lib/types.ts` (schema la final)
- Create: `lib/server/cheltuieli-stocate.ts`
- Test: `lib/server/cheltuieli-stocate.test.ts`

**Interfaces:**
- Consumes: `citesteColectie`, `scrieColectie` din `lib/server/stocare.ts` (Task 1).
- Produces:
  - `CheltuialaSchema` (Zod) și `type Cheltuiala = { id: string; proiect: string; descriere: string; furnizor: string | null; suma: number; data: string }` — în `lib/types.ts`
  - `citesteCheltuieli(): Cheltuiala[]`
  - `salveazaCheltuiala(c: Omit<Cheltuiala, 'id'>): Cheltuiala`
  - `stergeCheltuiala(id: string): void`
  - `class CheltuialaInexistenta extends Error`
  - Calea: `process.env.CALE_CHELTUIELI ?? 'date/cheltuieli.json'`, citită la fiecare apel.

- [ ] **Step 1: Scrie testele care pică**

```ts
// lib/server/cheltuieli-stocate.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Cheltuiala } from '../types';
import {
  CheltuialaInexistenta,
  citesteCheltuieli,
  salveazaCheltuiala,
  stergeCheltuiala,
} from './cheltuieli-stocate';

const cheltuialaTest: Omit<Cheltuiala, 'id'> = {
  proiect: 'Amenajare Popescu',
  descriere: 'Gresie și adeziv',
  furnizor: 'DEDEMAN SRL',
  suma: 350.5,
  data: '2026-07-09',
};

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'cheltuieli-test-'));
  process.env.CALE_CHELTUIELI = join(dosar, 'cheltuieli.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_CHELTUIELI;
});

describe('cheltuieli-stocate', () => {
  it('fișier inexistent → listă goală', () => {
    expect(citesteCheltuieli()).toEqual([]);
  });

  it('round-trip: salvează și citește înapoi, cu id generat', () => {
    const salvata = salveazaCheltuiala(cheltuialaTest);
    expect(salvata.id).toBeTruthy();
    expect(citesteCheltuieli()).toEqual([salvata]);
  });

  it('două salvări → id-uri diferite', () => {
    const a = salveazaCheltuiala(cheltuialaTest);
    const b = salveazaCheltuiala({ ...cheltuialaTest, descriere: 'Transport' });
    expect(a.id).not.toBe(b.id);
    expect(citesteCheltuieli()).toHaveLength(2);
  });

  it('ștergerea elimină cheltuiala și persistă', () => {
    const a = salveazaCheltuiala(cheltuialaTest);
    const b = salveazaCheltuiala({ ...cheltuialaTest, descriere: 'Transport' });
    stergeCheltuiala(a.id);
    expect(citesteCheltuieli()).toEqual([b]);
  });

  it('ștergere cu id inexistent → CheltuialaInexistenta', () => {
    expect(() => stergeCheltuiala('nu-exista')).toThrow(CheltuialaInexistenta);
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/cheltuieli-stocate.test.ts`
Expected: FAIL — modulul `./cheltuieli-stocate` nu există.

- [ ] **Step 3: Implementează**

În `lib/types.ts`, după `FacturaEmisaSchema`:

```ts
export const CheltuialaSchema = z.object({
  id: z.string(),
  proiect: z.string(),
  descriere: z.string(),
  furnizor: z.string().nullable(),
  suma: z.number(),
  data: z.string(),
});
```

Și lângă celelalte tipuri derivate:

```ts
export type Cheltuiala = z.infer<typeof CheltuialaSchema>;
```

```ts
// lib/server/cheltuieli-stocate.ts
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CheltuialaSchema, type Cheltuiala } from '../types';
import { citesteColectie, scrieColectie } from './stocare';

export class CheltuialaInexistenta extends Error {}

const SchemaCheltuieli = z.array(CheltuialaSchema);

function caleFisier(): string {
  return process.env.CALE_CHELTUIELI ?? 'date/cheltuieli.json';
}

export function citesteCheltuieli(): Cheltuiala[] {
  return citesteColectie(caleFisier(), SchemaCheltuieli);
}

export function salveazaCheltuiala(c: Omit<Cheltuiala, 'id'>): Cheltuiala {
  const cheltuieli = citesteCheltuieli(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const noua: Cheltuiala = { ...c, id: randomUUID() };
  cheltuieli.push(noua);
  scrieColectie(caleFisier(), cheltuieli);
  return noua;
}

export function stergeCheltuiala(id: string): void {
  const cheltuieli = citesteCheltuieli();
  const index = cheltuieli.findIndex((c) => c.id === id);
  if (index === -1) throw new CheltuialaInexistenta(`Nu există cheltuială cu id-ul ${id}`);
  cheltuieli.splice(index, 1);
  scrieColectie(caleFisier(), cheltuieli);
}
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/server/cheltuieli-stocate.ts lib/server/cheltuieli-stocate.test.ts
git commit -m "Model și stocare pentru cheltuieli pe proiect"
```

---

### Task 3: Agregare profitabilitate (funcții pure)

**Files:**
- Create: `lib/proiecte.ts`
- Test: `lib/proiecte.test.ts`

**Interfaces:**
- Consumes: `type FacturaEmisa` (cu `proiect`, Task 1), `type Cheltuiala` (Task 2) din `lib/types.ts`.
- Produces:
  - `interface ProfitProiect { proiect: string; venituri: number; cheltuieli: number; profit: number; marja: number | null }`
  - `peProiecte(facturi: FacturaEmisa[], cheltuieli: Cheltuiala[]): ProfitProiect[]` — venituri = suma `totalFaraTVA`; marja = profit/venituri în procente, rotunjită la 1 zecimală, `null` la venituri 0; facturile cu `proiect: null` excluse; sortare alfabetică după proiect.

- [ ] **Step 1: Scrie testele care pică**

```ts
// lib/proiecte.test.ts
import { describe, expect, it } from 'vitest';
import type { Cheltuiala, FacturaEmisa } from './types';
import { peProiecte } from './proiecte';

function factura(schimbari: Partial<FacturaEmisa>): FacturaEmisa {
  return {
    id: 'id-test',
    dataIncasarii: null,
    proiect: null,
    furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
    client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
    serie: 'FM',
    numar: '1',
    dataEmitere: '2026-07-09',
    dataScadenta: null,
    linii: [],
    totaluriPerCota: [],
    totalFaraTVA: 100,
    totalTVA: 21,
    total: 121,
    moneda: 'RON',
    incredereScazuta: [],
    ...schimbari,
  };
}

function cheltuiala(schimbari: Partial<Cheltuiala>): Cheltuiala {
  return {
    id: 'ch-test',
    proiect: 'Amenajare Popescu',
    descriere: 'Materiale',
    furnizor: null,
    suma: 40,
    data: '2026-07-09',
    ...schimbari,
  };
}

describe('peProiecte', () => {
  it('nimic → listă goală', () => {
    expect(peProiecte([], [])).toEqual([]);
  });

  it('agregă venituri (fără TVA) și cheltuieli pe proiect', () => {
    const facturi = [
      factura({ id: 'a', proiect: 'Amenajare Popescu', totalFaraTVA: 100 }),
      factura({ id: 'b', proiect: 'Amenajare Popescu', totalFaraTVA: 50 }),
      factura({ id: 'c', proiect: 'Zugrăvit Ionescu', totalFaraTVA: 200 }),
    ];
    const cheltuieli = [
      cheltuiala({ id: 'x', proiect: 'Amenajare Popescu', suma: 40 }),
      cheltuiala({ id: 'y', proiect: 'Amenajare Popescu', suma: 10.5 }),
    ];
    expect(peProiecte(facturi, cheltuieli)).toEqual([
      { proiect: 'Amenajare Popescu', venituri: 150, cheltuieli: 50.5, profit: 99.5, marja: 66.3 },
      { proiect: 'Zugrăvit Ionescu', venituri: 200, cheltuieli: 0, profit: 200, marja: 100 },
    ]);
  });

  it('facturile fără proiect nu apar', () => {
    expect(peProiecte([factura({ proiect: null })], [])).toEqual([]);
  });

  it('proiect doar cu cheltuieli → venituri 0, profit negativ, marjă null', () => {
    expect(peProiecte([], [cheltuiala({ suma: 40 })])).toEqual([
      { proiect: 'Amenajare Popescu', venituri: 0, cheltuieli: 40, profit: -40, marja: null },
    ]);
  });

  it('sortare alfabetică după proiect', () => {
    const rezultat = peProiecte(
      [factura({ id: 'a', proiect: 'Zugrăvit' }), factura({ id: 'b', proiect: 'Amenajare' })],
      [],
    );
    expect(rezultat.map((r) => r.proiect)).toEqual(['Amenajare', 'Zugrăvit']);
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/proiecte.test.ts`
Expected: FAIL — modulul `./proiecte` nu există.

- [ ] **Step 3: Implementează**

```ts
// lib/proiecte.ts
import type { Cheltuiala, FacturaEmisa } from './types';

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ProfitProiect {
  proiect: string;
  venituri: number;
  cheltuieli: number;
  profit: number;
  marja: number | null;
}

export function peProiecte(facturi: FacturaEmisa[], cheltuieli: Cheltuiala[]): ProfitProiect[] {
  const proiecte = new Map<string, { venituri: number; cheltuieli: number }>();
  for (const f of facturi) {
    if (!f.proiect) continue;
    const t = proiecte.get(f.proiect) ?? { venituri: 0, cheltuieli: 0 };
    t.venituri = rotunjit(t.venituri + f.totalFaraTVA);
    proiecte.set(f.proiect, t);
  }
  for (const c of cheltuieli) {
    const t = proiecte.get(c.proiect) ?? { venituri: 0, cheltuieli: 0 };
    t.cheltuieli = rotunjit(t.cheltuieli + c.suma);
    proiecte.set(c.proiect, t);
  }
  return Array.from(proiecte.entries())
    .map(([proiect, t]) => {
      const profit = rotunjit(t.venituri - t.cheltuieli);
      return {
        proiect,
        venituri: t.venituri,
        cheltuieli: t.cheltuieli,
        profit,
        // marja în procente, 1 zecimală; null când nu există venit (nu împărțim la 0)
        marja: t.venituri === 0 ? null : Math.round((profit / t.venituri) * 1000) / 10,
      };
    })
    .sort((a, b) => (a.proiect < b.proiect ? -1 : 1));
}
```

- [ ] **Step 4: Rulează testele — trebuie să treacă**

Run: `npx vitest run lib/proiecte.test.ts`
Expected: PASS, toate cele 5 teste.

- [ ] **Step 5: Commit**

```bash
git add lib/proiecte.ts lib/proiecte.test.ts
git commit -m "Agregare profitabilitate pe proiect: venituri, cheltuieli, profit, marjă"
```

---

### Task 4: API cheltuieli + parseaza + proiecte

**Files:**
- Create: `app/api/cheltuieli/route.ts`
- Create: `app/api/cheltuieli/parseaza/route.ts`
- Create: `app/api/proiecte/route.ts`
- Test: `app/api/cheltuieli/route.test.ts`, `app/api/cheltuieli/parseaza/route.test.ts`, `app/api/proiecte/route.test.ts`

**Interfaces:**
- Consumes: `citesteCheltuieli`, `salveazaCheltuiala`, `stergeCheltuiala`, `CheltuialaInexistenta` (Task 2); `citesteFacturi`, `salveazaFactura` (Task 1); `parseazaEFactura(xml: string): FacturaExtrasa` din `lib/import/efactura` (există); `genereazaEFacturaXml` din `lib/export/efactura-xml` (există, doar în teste).
- Produces:
  - `GET /api/cheltuieli` → 200 `{ cheltuieli }`; 500 `{ eroare }`
  - `POST /api/cheltuieli` body `{ proiect, descriere, furnizor, suma, data }` → 201 `{ cheltuiala }`; 400; 500
  - `DELETE /api/cheltuieli` body `{ id }` → 200 `{ ok: true }`; 400; 404; 500
  - `POST /api/cheltuieli/parseaza` body XML → 200 `{ furnizor, suma, data, descriere }`; 400
  - `GET /api/proiecte` → 200 `{ proiecte: string[] }` distinct + sortat; 500

- [ ] **Step 1: Scrie testele care pică**

```ts
// app/api/cheltuieli/route.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { salveazaCheltuiala } from '../../../lib/server/cheltuieli-stocate';
import { DELETE, GET, POST } from './route';

const bodyValid = {
  proiect: 'Amenajare Popescu',
  descriere: 'Gresie',
  furnizor: 'DEDEMAN SRL',
  suma: 350.5,
  data: '2026-07-09',
};

function cerere(metoda: string, body: unknown): Request {
  return new Request('http://test/api/cheltuieli', {
    method: metoda,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-cheltuieli-test-'));
  cale = join(dosar, 'cheltuieli.json');
  process.env.CALE_CHELTUIELI = cale;
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_CHELTUIELI;
});

describe('GET /api/cheltuieli', () => {
  it('fără cheltuieli → listă goală', async () => {
    const raspuns = await GET();
    expect(raspuns.status).toBe(200);
    expect(await raspuns.json()).toEqual({ cheltuieli: [] });
  });

  it('fișier corupt → 500 cu mesaj', async () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    const raspuns = await GET();
    expect(raspuns.status).toBe(500);
    expect((await raspuns.json()).eroare).toBeTruthy();
  });
});

describe('POST /api/cheltuieli', () => {
  it('cheltuială validă → 201 și persistată', async () => {
    const raspuns = await POST(cerere('POST', bodyValid));
    expect(raspuns.status).toBe(201);
    expect((await raspuns.json()).cheltuiala.id).toBeTruthy();
    expect((await (await GET()).json()).cheltuieli).toHaveLength(1);
  });

  it.each([
    ['sumă zero', { ...bodyValid, suma: 0 }],
    ['sumă negativă', { ...bodyValid, suma: -5 }],
    ['proiect gol', { ...bodyValid, proiect: '' }],
    ['descriere goală', { ...bodyValid, descriere: '' }],
    ['dată invalidă', { ...bodyValid, data: '2026-13-99' }],
  ])('%s → 400', async (_nume, body) => {
    expect((await POST(cerere('POST', body))).status).toBe(400);
  });
});

describe('DELETE /api/cheltuieli', () => {
  it('șterge cheltuiala', async () => {
    const salvata = salveazaCheltuiala(bodyValid);
    const raspuns = await DELETE(cerere('DELETE', { id: salvata.id }));
    expect(raspuns.status).toBe(200);
    expect((await (await GET()).json()).cheltuieli).toEqual([]);
  });

  it('id inexistent → 404', async () => {
    expect((await DELETE(cerere('DELETE', { id: 'nu-exista' }))).status).toBe(404);
  });

  it('body invalid → 400', async () => {
    expect((await DELETE(cerere('DELETE', { gresit: true }))).status).toBe(400);
  });
});
```

```ts
// app/api/cheltuieli/parseaza/route.test.ts
import { describe, expect, it } from 'vitest';
import type { FacturaExtrasa } from '../../../../lib/types';
import { genereazaEFacturaXml } from '../../../../lib/export/efactura-xml';
import { POST } from './route';

const facturaPrimita: FacturaExtrasa = {
  furnizor: { nume: 'DEDEMAN SRL', cui: 'RO14399840' },
  client: { nume: 'FIRMA MEA SRL', cui: 'RO18547290' },
  serie: 'DED',
  numar: '778',
  dataEmitere: '2026-07-01',
  dataScadenta: null,
  linii: [
    { descriere: 'Gresie', cantitate: 10, pretUnitar: 35.05, cotaTVA: 21, valoare: 350.5, tva: 73.61 },
  ],
  totaluriPerCota: [{ cota: 21, baza: 350.5, tva: 73.61 }],
  totalFaraTVA: 350.5,
  totalTVA: 73.61,
  total: 424.11,
  moneda: 'RON',
  incredereScazuta: [],
};

function cerereXml(corp: string): Request {
  return new Request('http://test/api/cheltuieli/parseaza', {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml' },
    body: corp,
  });
}

describe('POST /api/cheltuieli/parseaza', () => {
  it('rotund: XML-ul generat de aplicație se parsează în câmpurile cheltuielii', async () => {
    const raspuns = await POST(cerereXml(genereazaEFacturaXml(facturaPrimita)));
    expect(raspuns.status).toBe(200);
    const body = await raspuns.json();
    expect(body.furnizor).toBe('DEDEMAN SRL');
    expect(body.suma).toBe(350.5);
    expect(body.data).toBe('2026-07-01');
    expect(body.descriere).toContain('DED-778');
  });

  it('XML invalid → 400', async () => {
    expect((await POST(cerereXml('<nu-e-factura/>'))).status).toBe(400);
  });

  it('body gol → 400', async () => {
    expect((await POST(cerereXml(''))).status).toBe(400);
  });
});
```

```ts
// app/api/proiecte/route.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../../../lib/types';
import { salveazaFactura } from '../../../lib/server/facturi-stocate';
import { salveazaCheltuiala } from '../../../lib/server/cheltuieli-stocate';
import { GET } from './route';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '1',
  dataEmitere: '2026-07-09',
  dataScadenta: null,
  linii: [],
  totaluriPerCota: [],
  totalFaraTVA: 100,
  totalTVA: 21,
  total: 121,
  moneda: 'RON',
  incredereScazuta: [],
};

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-proiecte-test-'));
  process.env.CALE_FACTURI = join(dosar, 'facturi.json');
  process.env.CALE_CHELTUIELI = join(dosar, 'cheltuieli.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
  delete process.env.CALE_CHELTUIELI;
});

describe('GET /api/proiecte', () => {
  it('nimic → listă goală', async () => {
    expect(await (await GET()).json()).toEqual({ proiecte: [] });
  });

  it('distinct din facturi + cheltuieli, sortat, fără null', async () => {
    salveazaFactura(facturaTest, 'Zugrăvit');
    salveazaFactura({ ...facturaTest, numar: '2' }, 'Amenajare');
    salveazaFactura({ ...facturaTest, numar: '3' }); // fără proiect
    salveazaCheltuiala({ proiect: 'Amenajare', descriere: 'x', furnizor: null, suma: 1, data: '2026-07-09' });
    salveazaCheltuiala({ proiect: 'Instalații', descriere: 'y', furnizor: null, suma: 1, data: '2026-07-09' });
    expect(await (await GET()).json()).toEqual({ proiecte: ['Amenajare', 'Instalații', 'Zugrăvit'] });
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run app/api/cheltuieli app/api/proiecte`
Expected: FAIL — modulele `./route` nu există.

- [ ] **Step 3: Implementează cele 3 handler-e**

```ts
// app/api/cheltuieli/route.ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  CheltuialaInexistenta,
  citesteCheltuieli,
  salveazaCheltuiala,
  stergeCheltuiala,
} from '../../../lib/server/cheltuieli-stocate';

function mesajEroare(e: unknown, implicit: string): string {
  return e instanceof Error ? e.message : implicit;
}

export async function GET(): Promise<Response> {
  try {
    return NextResponse.json({ cheltuieli: citesteCheltuieli() });
  } catch (e) {
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Citirea cheltuielilor a eșuat') },
      { status: 500 },
    );
  }
}

const PostSchema = z.object({
  proiect: z.string().min(1),
  descriere: z.string().min(1),
  furnizor: z.string().nullable(),
  suma: z.number().positive(),
  data: z.iso.date(),
});

export async function POST(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }

  const parsat = PostSchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json(
      { eroare: 'Date invalide: aștept { proiect, descriere, furnizor, suma > 0, data ISO }' },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json({ cheltuiala: salveazaCheltuiala(parsat.data) }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Salvarea cheltuielii a eșuat') },
      { status: 500 },
    );
  }
}

const DeleteSchema = z.object({ id: z.string() });

export async function DELETE(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }

  const parsat = DeleteSchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Date invalide: aștept { id }' }, { status: 400 });
  }

  try {
    stergeCheltuiala(parsat.data.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const status = e instanceof CheltuialaInexistenta ? 404 : 500;
    return NextResponse.json({ eroare: mesajEroare(e, 'Ștergerea a eșuat') }, { status });
  }
}
```

```ts
// app/api/cheltuieli/parseaza/route.ts
import { NextResponse } from 'next/server';
import { parseazaEFactura } from '../../../../lib/import/efactura';

// Doar extrage câmpurile pentru pre-completarea formularului — NU salvează nimic.
export async function POST(cerere: Request): Promise<Response> {
  const xml = await cerere.text();
  if (!xml.trim()) {
    return NextResponse.json({ eroare: 'Aștept XML-ul e-Factura în body' }, { status: 400 });
  }
  try {
    const f = parseazaEFactura(xml);
    return NextResponse.json({
      furnizor: f.furnizor.nume,
      suma: f.totalFaraTVA,
      data: f.dataEmitere,
      descriere: `Factură ${f.serie ? `${f.serie}-` : ''}${f.numar} — ${f.furnizor.nume}`,
    });
  } catch {
    return NextResponse.json(
      { eroare: 'XML-ul nu a putut fi citit ca e-Factura. Verifică fișierul.' },
      { status: 400 },
    );
  }
}
```

```ts
// app/api/proiecte/route.ts
import { NextResponse } from 'next/server';
import { citesteFacturi } from '../../../lib/server/facturi-stocate';
import { citesteCheltuieli } from '../../../lib/server/cheltuieli-stocate';

export async function GET(): Promise<Response> {
  try {
    const nume = new Set<string>();
    for (const f of citesteFacturi()) if (f.proiect) nume.add(f.proiect);
    for (const c of citesteCheltuieli()) nume.add(c.proiect);
    return NextResponse.json({ proiecte: Array.from(nume).sort() });
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea proiectelor a eșuat' },
      { status: 500 },
    );
  }
}
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot. Dacă testul „rotund" din parseaza pică pe altceva decât status/câmpuri (de ex. parserul aruncă pe XML-ul propriu), citește mesajul de eroare din `lib/import/efactura.ts` și raportează BLOCKED — nu modifica parserul.

- [ ] **Step 5: Commit**

```bash
git add app/api/cheltuieli app/api/proiecte
git commit -m "API cheltuieli (CRUD + parse XML e-Factura) și API proiecte"
```

---

### Task 5: Emiterea acceptă proiect + câmp în formular

**Files:**
- Modify: `app/api/emite/route.ts`
- Modify: `app/page.tsx`
- Test: `app/api/emite/route.test.ts` (completări)

**Interfaces:**
- Consumes: `salveazaFactura(f, proiect)` (Task 1); `GET /api/proiecte` (Task 4).
- Produces: `POST /api/emite` acceptă body `{ factura, proiect? }` (`proiect: z.string().nullable().optional()`, string gol → `null`); formularul de emitere trimite proiectul și oferă autocomplete nativ.

- [ ] **Step 1: Adaugă testele care pică**

În `app/api/emite/route.test.ts`, în `describe('POST /api/emite')`:

```ts
  it('cu proiect → proiectul salvat pe factură', async () => {
    await POST(cerere({ factura, proiect: 'Amenajare Popescu' }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].proiect).toBe('Amenajare Popescu');
  });

  it('fără proiect sau cu string gol → proiect null', async () => {
    await POST(cerere({ factura }));
    await POST(cerere({ factura, proiect: '  ' }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].proiect).toBeNull();
    expect(salvate[1].proiect).toBeNull();
  });
```

- [ ] **Step 2: Rulează testele — cele 2 noi trebuie să pice**

Run: `npx vitest run app/api/emite/route.test.ts`
Expected: FAIL — `proiect` e ignorat de handler (rămâne null în primul test... primul test pică pe `toBe('Amenajare Popescu')`).

- [ ] **Step 3: Modifică handler-ul**

În `app/api/emite/route.ts`:

```ts
const BodySchema = z.object({
  factura: FacturaExtrasaSchema,
  proiect: z.string().nullable().optional(),
});
```

Și în corpul funcției, înlocuiește apelul de salvare:

```ts
  const f = parsat.data.factura;
  const proiect = parsat.data.proiect?.trim() || null;

  try {
    salveazaFactura(f, proiect);
  } catch (e) {
    const mesaj = e instanceof Error ? e.message : 'Salvarea facturii a eșuat';
    return NextResponse.json({ eroare: mesaj }, { status: 500 });
  }
```

- [ ] **Step 4: Câmpul în formular**

În `app/page.tsx`:

1. Stări noi, lângă `const [dataScadenta, setDataScadenta] = useState('');`:

```tsx
  const [proiect, setProiect] = useState('');
  const [proiecte, setProiecte] = useState<string[]>([]);
```

2. Efect nou, după `useEffect`-ul cu `firma-mea`:

```tsx
  useEffect(() => {
    fetch('/api/proiecte')
      .then((r) => r.json())
      // eslint-disable-next-line react-hooks/set-state-in-effect
      .then((body) => setProiecte(body.proiecte ?? []))
      .catch(() => {}); // autocomplete-ul e opțional; fără el formularul merge
  }, []);
```

3. În `descarcaXml`, body-ul devine:

```tsx
      body: JSON.stringify({ factura, proiect: proiect.trim() || null }),
```

4. În `<div className="rand-antet-factura">`, după label-ul „Scadență":

```tsx
        <label>
          Proiect (opțional)
          <input
            list="lista-proiecte"
            value={proiect}
            onChange={(e) => setProiect(e.target.value)}
            placeholder="ex: Amenajare Popescu"
          />
          <datalist id="lista-proiecte">
            {proiecte.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
```

- [ ] **Step 5: Rulează toată suita + lint — trebuie să treacă**

Run: `npx vitest run && npm run lint`
Expected: PASS tot, lint curat.

- [ ] **Step 6: Commit**

```bash
git add app/api/emite/route.ts app/api/emite/route.test.ts app/page.tsx
git commit -m "Emiterea primește proiectul: câmp cu autocomplete nativ în formular"
```

---

### Task 6: Pagina /proiecte + linkuri + README

**Files:**
- Create: `app/proiecte/page.tsx`
- Modify: `app/globals.css` (clase noi la final)
- Modify: `app/page.tsx` (link în paragraf)
- Modify: `app/cash-flow/page.tsx` (link în paragraf)
- Modify: `README.md`

**Interfaces:**
- Consumes: `peProiecte`, `ProfitProiect` din `lib/proiecte` (Task 3); `GET /api/facturi` (există); `GET/POST/DELETE /api/cheltuieli`, `POST /api/cheltuieli/parseaza` (Task 4); tipurile `FacturaEmisa`, `Cheltuiala`; clasele CSS existente `container`, `antet`, `descriere`, `avertisment`, `tabel-scroll`, `tabel-facturi`, `num`, `celula-rosu`, `rand-linii`, `tabel-linii`.
- Produces: pagină la `/proiecte`. Fără teste de componentă (nu există jsdom în proiect; logica e testată în Task 3/4) — verificare manuală la Step 4.

- [ ] **Step 1: Scrie pagina**

```tsx
// app/proiecte/page.tsx
'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Cheltuiala, FacturaEmisa } from '../../lib/types';
import { peProiecte } from '../../lib/proiecte';

function azi(): string {
  return new Date().toISOString().slice(0, 10);
}

interface FormCheltuiala {
  descriere: string;
  suma: string;
  data: string;
  furnizor: string;
}

const FORM_GOL: FormCheltuiala = { descriere: '', suma: '', data: '', furnizor: '' };

export default function Proiecte() {
  const [facturi, setFacturi] = useState<FacturaEmisa[] | null>(null);
  const [cheltuieli, setCheltuieli] = useState<Cheltuiala[] | null>(null);
  const [eroare, setEroare] = useState<string | null>(null);
  const [deschis, setDeschis] = useState<string | null>(null);
  const [form, setForm] = useState<FormCheltuiala>({ ...FORM_GOL, data: azi() });

  async function incarca() {
    try {
      const [rf, rc] = await Promise.all([fetch('/api/facturi'), fetch('/api/cheltuieli')]);
      const bf = await rf.json();
      const bc = await rc.json();
      if (!rf.ok) {
        setEroare(bf.eroare);
        return;
      }
      if (!rc.ok) {
        setEroare(bc.eroare);
        return;
      }
      setEroare(null);
      setFacturi(bf.facturi);
      setCheltuieli(bc.cheltuieli);
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  useEffect(() => {
    incarca();
  }, []);

  async function adaugaCheltuiala(proiect: string) {
    try {
      const r = await fetch('/api/cheltuieli', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proiect,
          descriere: form.descriere.trim(),
          suma: Number(form.suma),
          data: form.data,
          furnizor: form.furnizor.trim() || null,
        }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setForm({ ...FORM_GOL, data: azi() });
      setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function stergeCheltuiala(id: string) {
    try {
      const r = await fetch('/api/cheltuieli', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function preCompleteazaDinXml(fisier: File) {
    try {
      const r = await fetch('/api/cheltuieli/parseaza', {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml' },
        body: await fisier.text(),
      });
      const body = await r.json();
      if (!r.ok) {
        setEroare(body.eroare);
        return;
      }
      setEroare(null);
      setForm({
        descriere: body.descriere,
        suma: String(body.suma),
        data: body.data,
        furnizor: body.furnizor ?? '',
      });
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  const randuri = peProiecte(facturi ?? [], cheltuieli ?? []);
  const formValid = form.descriere.trim() !== '' && Number(form.suma) > 0 && form.data !== '';

  return (
    <main className="container">
      <header className="antet">
        <h1>Proiecte</h1>
        <p className="descriere">
          Profitabilitate pe proiect: venituri (fără TVA) minus cheltuieli. Pui numele proiectului
          pe factură la emitere; cheltuielile le adaugi aici — de mână sau din XML e-Factura.{' '}
          <Link href="/">← Emitere</Link> · <Link href="/cash-flow">Cash-flow</Link>
        </p>
      </header>

      {eroare && <p className="avertisment">{eroare}</p>}

      <div className="tabel-scroll">
        <table className="tabel-facturi">
          <thead>
            <tr>
              <th>Proiect</th>
              <th className="num">Venituri</th>
              <th className="num">Cheltuieli</th>
              <th className="num">Profit</th>
              <th className="num">Marjă</th>
            </tr>
          </thead>
          <tbody>
            {randuri.map((r) => {
              const eDeschis = deschis === r.proiect;
              const facturiProiect = (facturi ?? []).filter((f) => f.proiect === r.proiect);
              const cheltuieliProiect = (cheltuieli ?? []).filter((c) => c.proiect === r.proiect);
              return (
                <Fragment key={r.proiect}>
                  <tr
                    className="rand-proiect"
                    onClick={() => {
                      setDeschis(eDeschis ? null : r.proiect);
                      setForm({ ...FORM_GOL, data: azi() });
                    }}
                  >
                    <td>
                      {eDeschis ? '▾' : '▸'} {r.proiect}
                    </td>
                    <td className="num">{r.venituri.toFixed(2)}</td>
                    <td className="num">{r.cheltuieli.toFixed(2)}</td>
                    <td className={r.profit < 0 ? 'num celula-rosu' : 'num'}>
                      {r.profit.toFixed(2)}
                    </td>
                    <td className="num">{r.marja === null ? '—' : `${r.marja.toFixed(1)}%`}</td>
                  </tr>
                  {eDeschis && (
                    <tr className="rand-linii">
                      <td colSpan={5}>
                        <h3 className="titlu-detaliu">Facturi emise</h3>
                        {facturiProiect.length === 0 ? (
                          <p className="detaliu-gol">Nicio factură pe acest proiect.</p>
                        ) : (
                          <table className="tabel-linii">
                            <thead>
                              <tr>
                                <th>Factură</th>
                                <th>Data</th>
                                <th className="num">Valoare fără TVA</th>
                              </tr>
                            </thead>
                            <tbody>
                              {facturiProiect.map((f) => (
                                <tr key={f.id}>
                                  <td>{f.serie ? `${f.serie}-${f.numar}` : f.numar}</td>
                                  <td>{f.dataEmitere}</td>
                                  <td className="num">{f.totalFaraTVA.toFixed(2)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}

                        <h3 className="titlu-detaliu">Cheltuieli</h3>
                        {cheltuieliProiect.length === 0 ? (
                          <p className="detaliu-gol">Nicio cheltuială încă.</p>
                        ) : (
                          <table className="tabel-linii">
                            <thead>
                              <tr>
                                <th>Descriere</th>
                                <th>Furnizor</th>
                                <th>Data</th>
                                <th className="num">Sumă fără TVA</th>
                                <th />
                              </tr>
                            </thead>
                            <tbody>
                              {cheltuieliProiect.map((c) => (
                                <tr key={c.id}>
                                  <td>{c.descriere}</td>
                                  <td>{c.furnizor ?? '—'}</td>
                                  <td>{c.data}</td>
                                  <td className="num">{c.suma.toFixed(2)}</td>
                                  <td>
                                    <button type="button" onClick={() => stergeCheltuiala(c.id)}>
                                      Șterge
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}

                        <div className="form-cheltuiala">
                          <label>
                            Descriere
                            <input
                              value={form.descriere}
                              onChange={(e) => setForm({ ...form, descriere: e.target.value })}
                              placeholder="ex: Gresie și adeziv"
                            />
                          </label>
                          <label>
                            Sumă fără TVA
                            <input
                              type="number"
                              step="0.01"
                              value={form.suma}
                              onChange={(e) => setForm({ ...form, suma: e.target.value })}
                            />
                          </label>
                          <label>
                            Data
                            <input
                              type="date"
                              value={form.data}
                              onChange={(e) => setForm({ ...form, data: e.target.value })}
                            />
                          </label>
                          <label>
                            Furnizor (opțional)
                            <input
                              value={form.furnizor}
                              onChange={(e) => setForm({ ...form, furnizor: e.target.value })}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={!formValid}
                            onClick={() => adaugaCheltuiala(r.proiect)}
                          >
                            Adaugă cheltuială
                          </button>
                          <label className="din-xml">
                            Din XML e-Factura
                            <input
                              type="file"
                              accept=".xml,application/xml,text/xml"
                              onChange={(e) => {
                                const fisier = e.target.files?.[0];
                                if (fisier) preCompleteazaDinXml(fisier);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {facturi !== null && cheltuieli !== null && randuri.length === 0 && (
              <tr>
                <td colSpan={5}>
                  Niciun proiect încă. Pune un nume de proiect pe o factură la emitere sau adaugă o
                  cheltuială — proiectul apare singur.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
```

Notă: rândul de stare goală nu are cum să ofere formular de cheltuială (formularul stă pe un proiect existent) — prima cheltuială a unui proiect nou se face punând proiectul pe o factură întâi, cum spune mesajul. Limitare asumată în spec (proiectul „există" când ceva îl folosește).

- [ ] **Step 2: Adaugă stilurile la finalul `app/globals.css`**

```css
/* Proiecte: rândul expandabil și formularul de cheltuieli. */
.rand-proiect {
  cursor: pointer;
}

.titlu-detaliu {
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--cerneala-slaba);
  margin: 12px 0 6px;
}

.detaliu-gol {
  color: var(--cerneala-slaba);
  font-size: 14px;
  margin-bottom: 8px;
}

.form-cheltuiala {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: flex-end;
  margin: 14px 0 6px;
}

.form-cheltuiala label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  color: var(--cerneala-slaba);
}

.form-cheltuiala input {
  padding: 6px 8px;
  border: 1px solid var(--linie-tare);
  background: var(--coala);
  color: var(--cerneala);
}

.form-cheltuiala button {
  padding: 7px 12px;
}

.din-xml input[type='file'] {
  font-size: 12px;
  border: none;
  padding: 0;
}
```

- [ ] **Step 3: Linkuri + README**

În `app/page.tsx`, paragraful `descriere` — adaugă linkul spre proiecte după cel de cash-flow:

```tsx
          <Link href="/cash-flow">Vezi cash-flow →</Link> ·{' '}
          <Link href="/proiecte">Proiecte →</Link>
```

În `app/cash-flow/page.tsx`, în paragraful `descriere`, după `<Link href="/">← Înapoi la emitere</Link>` adaugă:

```tsx
          {' '}· <Link href="/proiecte">Proiecte →</Link>
```

În `README.md`, la finalul listei „Ce face acum (MVP)":

```markdown
- Câmp „Proiect" pe factură (autocomplete) și cheltuieli pe proiect —
  manual sau din XML e-Factura
- Pagina `/proiecte`: venituri / cheltuieli / profit / marjă pe proiect
```

Și din „Urmează (din spec)" șterge rândul:

```markdown
- Profitabilitate pe proiect (venituri minus cheltuieli)
```

- [ ] **Step 4: Verificare manuală end-to-end**

Run: `npm run dev`, apoi:
1. Emite o factură cu proiect „Amenajare Popescu" → apare în `date/facturi.json` cu `proiect`.
2. Emite a doua factură fără proiect.
3. `/proiecte`: tabelul arată „Amenajare Popescu" cu veniturile fără TVA; factura fără proiect NU apare.
4. Expand → adaugă cheltuială manuală → cheltuielile și profitul se actualizează; marja scade.
5. „Din XML e-Factura" cu un XML descărcat de la emitere → formularul se pre-completează; salvează.
6. Șterge o cheltuială → dispare, cifrele se refac.
7. Autocomplete: la emitere, câmpul Proiect sugerează „Amenajare Popescu".
8. Linkurile emitere ↔ cash-flow ↔ proiecte merg în ambele sensuri.

Expected: toate cele 8 comportamente, fără erori în consolă.

- [ ] **Step 5: Rulează toată suita + lint + build**

Run: `npx vitest run && npm run lint && npm run build`
Expected: teste PASS, lint curat, build ok cu ruta `/proiecte`.

- [ ] **Step 6: Commit**

```bash
git add app/proiecte/page.tsx app/globals.css app/page.tsx app/cash-flow/page.tsx README.md
git commit -m "Pagina de proiecte: profitabilitate, cheltuieli manuale și din XML"
```
