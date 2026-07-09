# Pachetul lunar pentru contabil — Plan de implementare

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un buton pe `/cash-flow` care descarcă, pentru o lună aleasă, un ZIP cu XML-ul Saga al facturilor emise și registrul de casă (Excel) — pachetul pe care contabilul îl importă în Saga.

**Architecture:** Filtrarea pe lună e pură (`lib/pachet-contabil.ts`). Registrul Excel e un generator nou peste exceljs (`lib/export/registru-excel.ts`), refolosind `dataSaga` din `lib/export/saga.ts` (devine export). API-ul `GET /api/pachet-contabil?luna=YYYY-MM` împachetează cu jszip (deja pe disc ca dependență a exceljs; se declară în package.json). UI: selector nativ de lună + buton pe pagina de cash-flow.

**Tech Stack:** Next.js 16.2.10, Zod 4, exceljs (există), jszip ^3.10.1 (există pe disc — doar declarat), Vitest 4.

## Global Constraints

- TDD obligatoriu: test roșu întâi (CLAUDE.md). Cod, identificatori, mesaje commit, texte UI în **română**.
- Spec: `docs/superpowers/specs/2026-07-10-pachet-contabil-design.md`.
- Rulare teste: `npx vitest run`.
- Singura schimbare de dependențe: `"jszip": "^3.10.1"` în `dependencies` (versiunea deja instalată — `npm install` nu descarcă nimic nou, doar actualizează lock-ul).
- Bani rotunjiți cu `Math.round(n * 100) / 100`. Date în Excel în format `zz.ll.aaaa`.
- Suma încasării = `total` (cu TVA); suma plății = `suma` cheltuielii (fără TVA — limitare notată în Excel).
- Fără sold inițial în registru (nu îl cunoaștem).
- Fișier corupt → 500 cu mesaj; lună goală → 404; lună invalidă → 400.
- `date/` e în `.gitignore` — nu commitezi nimic din el.

---

### Task 1: Filtrare pe lună (funcții pure)

**Files:**
- Create: `lib/pachet-contabil.ts`
- Test: `lib/pachet-contabil.test.ts`

**Interfaces:**
- Consumes: `type FacturaEmisa`, `type Cheltuiala` din `lib/types.ts` (există).
- Produces:
  - `interface RandRegistru { data: string; tip: 'incasare' | 'plata'; document: string; partener: string; suma: number }`
  - `interface MiscariLuna { emiseInLuna: FacturaEmisa[]; randuriRegistru: RandRegistru[]; totalIncasari: number; totalPlati: number }`
  - `miscariLuna(facturi: FacturaEmisa[], cheltuieli: Cheltuiala[], luna: string): MiscariLuna` — `luna` e `'YYYY-MM'`; apartenența prin `startsWith(luna)`; încasarea intră în luna `dataIncasarii` cu suma `total`; plățile din cheltuieli cu suma `suma`; sortare cronologică, la aceeași dată încasările întâi.

- [ ] **Step 1: Scrie testele care pică**

```ts
// lib/pachet-contabil.test.ts
import { describe, expect, it } from 'vitest';
import type { Cheltuiala, FacturaEmisa } from './types';
import { miscariLuna } from './pachet-contabil';

function factura(schimbari: Partial<FacturaEmisa>): FacturaEmisa {
  return {
    id: 'id-test',
    dataIncasarii: null,
    proiect: null,
    furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
    client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
    serie: 'FM',
    numar: '1',
    dataEmitere: '2026-06-15',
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
    proiect: 'Amenajare',
    descriere: 'Gresie',
    furnizor: 'DEDEMAN SRL',
    suma: 40,
    data: '2026-06-20',
    ...schimbari,
  };
}

describe('miscariLuna', () => {
  it('nimic → gol peste tot', () => {
    expect(miscariLuna([], [], '2026-06')).toEqual({
      emiseInLuna: [],
      randuriRegistru: [],
      totalIncasari: 0,
      totalPlati: 0,
    });
  });

  it('emiseInLuna respectă granițele lunii (31.05 nu, 01.06 și 30.06 da, 01.07 nu)', () => {
    const facturi = [
      factura({ id: 'a', dataEmitere: '2026-05-31' }),
      factura({ id: 'b', dataEmitere: '2026-06-01' }),
      factura({ id: 'c', dataEmitere: '2026-06-30' }),
      factura({ id: 'd', dataEmitere: '2026-07-01' }),
    ];
    expect(miscariLuna(facturi, [], '2026-06').emiseInLuna.map((f) => f.id)).toEqual(['b', 'c']);
  });

  it('încasarea intră în luna dataIncasarii, nu a emiterii, cu suma cu TVA', () => {
    const facturi = [
      factura({ id: 'a', dataEmitere: '2026-05-10', dataIncasarii: '2026-06-05', total: 121 }),
    ];
    const m = miscariLuna(facturi, [], '2026-06');
    expect(m.emiseInLuna).toEqual([]);
    expect(m.randuriRegistru).toEqual([
      {
        data: '2026-06-05',
        tip: 'incasare',
        document: 'Factura FM-1',
        partener: 'CLIENT SRL',
        suma: 121,
      },
    ]);
    expect(m.totalIncasari).toBe(121);
  });

  it('factură fără serie → documentul e doar numărul', () => {
    const facturi = [factura({ serie: null, numar: '7', dataIncasarii: '2026-06-05' })];
    expect(miscariLuna(facturi, [], '2026-06').randuriRegistru[0].document).toBe('Factura 7');
  });

  it('plățile vin din cheltuielile lunii; furnizor lipsă → „—"', () => {
    const cheltuieli = [
      cheltuiala({ id: 'x', data: '2026-06-20', suma: 40 }),
      cheltuiala({ id: 'y', data: '2026-06-25', suma: 10.5, furnizor: null }),
      cheltuiala({ id: 'z', data: '2026-07-01', suma: 99 }),
    ];
    const m = miscariLuna([], cheltuieli, '2026-06');
    expect(m.randuriRegistru).toHaveLength(2);
    expect(m.randuriRegistru[1]).toEqual({
      data: '2026-06-25',
      tip: 'plata',
      document: 'Gresie',
      partener: '—',
      suma: 10.5,
    });
    expect(m.totalPlati).toBe(50.5);
  });

  it('sortare cronologică; la aceeași dată încasarea înaintea plății', () => {
    const facturi = [factura({ dataIncasarii: '2026-06-20', total: 121 })];
    const cheltuieli = [
      cheltuiala({ id: 'x', data: '2026-06-20' }),
      cheltuiala({ id: 'y', data: '2026-06-05' }),
    ];
    const m = miscariLuna(facturi, cheltuieli, '2026-06');
    expect(m.randuriRegistru.map((r) => `${r.data} ${r.tip}`)).toEqual([
      '2026-06-05 plata',
      '2026-06-20 incasare',
      '2026-06-20 plata',
    ]);
  });

  it('totalurile se rotunjesc la 2 zecimale', () => {
    const cheltuieli = [
      cheltuiala({ id: 'x', suma: 0.1 }),
      cheltuiala({ id: 'y', suma: 0.2 }),
    ];
    expect(miscariLuna([], cheltuieli, '2026-06').totalPlati).toBe(0.3);
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/pachet-contabil.test.ts`
Expected: FAIL — modulul `./pachet-contabil` nu există.

- [ ] **Step 3: Implementează**

```ts
// lib/pachet-contabil.ts
import type { Cheltuiala, FacturaEmisa } from './types';

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface RandRegistru {
  data: string; // YYYY-MM-DD
  tip: 'incasare' | 'plata';
  document: string;
  partener: string;
  suma: number;
}

export interface MiscariLuna {
  emiseInLuna: FacturaEmisa[];
  randuriRegistru: RandRegistru[];
  totalIncasari: number;
  totalPlati: number;
}

export function miscariLuna(
  facturi: FacturaEmisa[],
  cheltuieli: Cheltuiala[],
  luna: string,
): MiscariLuna {
  const emiseInLuna = facturi.filter((f) => f.dataEmitere.startsWith(luna));

  const incasari: RandRegistru[] = facturi
    .filter((f) => f.dataIncasarii?.startsWith(luna))
    .map((f) => ({
      data: f.dataIncasarii as string,
      tip: 'incasare' as const,
      document: `Factura ${f.serie ? `${f.serie}-` : ''}${f.numar}`,
      partener: f.client.nume,
      suma: f.total, // banii intrați efectiv — cu TVA
    }));

  const plati: RandRegistru[] = cheltuieli
    .filter((c) => c.data.startsWith(luna))
    .map((c) => ({
      data: c.data,
      tip: 'plata' as const,
      document: c.descriere,
      partener: c.furnizor ?? '—',
      suma: c.suma,
    }));

  const randuriRegistru = [...incasari, ...plati].sort((a, b) => {
    if (a.data !== b.data) return a.data < b.data ? -1 : 1;
    if (a.tip === b.tip) return 0;
    return a.tip === 'incasare' ? -1 : 1;
  });

  return {
    emiseInLuna,
    randuriRegistru,
    totalIncasari: rotunjit(incasari.reduce((s, r) => s + r.suma, 0)),
    totalPlati: rotunjit(plati.reduce((s, r) => s + r.suma, 0)),
  };
}
```

- [ ] **Step 4: Rulează testele — trebuie să treacă**

Run: `npx vitest run lib/pachet-contabil.test.ts`
Expected: PASS, toate cele 7 teste.

- [ ] **Step 5: Commit**

```bash
git add lib/pachet-contabil.ts lib/pachet-contabil.test.ts
git commit -m "Mișcările lunii: facturi emise, încasări și plăți pentru pachetul contabil"
```

---

### Task 2: Registrul de casă în Excel

**Files:**
- Modify: `lib/export/saga.ts` (exportă `dataSaga` — acum e privată)
- Create: `lib/export/registru-excel.ts`
- Test: `lib/export/registru-excel.test.ts`

**Interfaces:**
- Consumes: `RandRegistru` din `lib/pachet-contabil` (Task 1); `dataSaga(iso: string | null): string` din `lib/export/saga.ts` (după export); `exceljs` (există — pattern în `lib/export/excel.ts`).
- Produces: `genereazaRegistruExcel(randuri: RandRegistru[], totalIncasari: number, totalPlati: number, luna: string): Promise<Buffer>` — foaia „Registru": titlu, notă TVA, antet Data|Tip|Document|Partener|Încasare|Plată, un rând pe mișcare, rând de totaluri; datele `zz.ll.aaaa`.

- [ ] **Step 1: Scrie testul care pică**

```ts
// lib/export/registru-excel.test.ts
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import type { RandRegistru } from '../pachet-contabil';
import { genereazaRegistruExcel } from './registru-excel';

async function citeste(buffer: Buffer): Promise<ExcelJS.Worksheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const foaie = wb.getWorksheet('Registru');
  if (!foaie) throw new Error('Lipsește foaia Registru');
  return foaie;
}

const randuri: RandRegistru[] = [
  { data: '2026-06-05', tip: 'incasare', document: 'Factura FM-1', partener: 'CLIENT SRL', suma: 121 },
  { data: '2026-06-20', tip: 'plata', document: 'Gresie', partener: 'DEDEMAN SRL', suma: 40 },
];

describe('genereazaRegistruExcel', () => {
  it('round-trip: rândurile și totalurile se citesc înapoi corect', async () => {
    const foaie = await citeste(await genereazaRegistruExcel(randuri, 121, 40, '2026-06'));

    // rândul 1: titlul conține luna
    expect(String(foaie.getRow(1).getCell(1).value)).toContain('2026-06');
    // rândul 4: antetul
    expect(foaie.getRow(4).getCell(1).value).toBe('Data');
    expect(foaie.getRow(4).getCell(5).value).toBe('Încasare');
    // rândul 5: încasarea — data în format Saga, suma pe coloana Încasare
    expect(foaie.getRow(5).getCell(1).value).toBe('05.06.2026');
    expect(foaie.getRow(5).getCell(2).value).toBe('Încasare');
    expect(foaie.getRow(5).getCell(4).value).toBe('CLIENT SRL');
    expect(foaie.getRow(5).getCell(5).value).toBe(121);
    // rândul 6: plata — suma pe coloana Plată, Încasare goală
    expect(foaie.getRow(6).getCell(6).value).toBe(40);
    expect(foaie.getRow(6).getCell(5).value).toBeNull();
    // rândul 7: totalurile
    expect(foaie.getRow(7).getCell(4).value).toBe('Total');
    expect(foaie.getRow(7).getCell(5).value).toBe(121);
    expect(foaie.getRow(7).getCell(6).value).toBe(40);
  });

  it('nota despre TVA apare în antet', async () => {
    const foaie = await citeste(await genereazaRegistruExcel(randuri, 121, 40, '2026-06'));
    expect(String(foaie.getRow(2).getCell(1).value)).toMatch(/TVA/);
  });
});
```

- [ ] **Step 2: Rulează testul — trebuie să pice**

Run: `npx vitest run lib/export/registru-excel.test.ts`
Expected: FAIL — modulul `./registru-excel` nu există.

- [ ] **Step 3: Implementează**

În `lib/export/saga.ts`, funcția `dataSaga` devine exportată (doar cuvântul `export` în față — corpul neschimbat):

```ts
export function dataSaga(iso: string | null): string {
```

```ts
// lib/export/registru-excel.ts
import ExcelJS from 'exceljs';
import type { RandRegistru } from '../pachet-contabil';
import { dataSaga } from './saga';

const FORMAT_NUMERIC = '#,##0.00';

export async function genereazaRegistruExcel(
  randuri: RandRegistru[],
  totalIncasari: number,
  totalPlati: number,
  luna: string,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const foaie = wb.addWorksheet('Registru');

  foaie.addRow([`Registru de casă și bancă — luna ${luna}`]).font = { bold: true };
  foaie.addRow(['Notă: plățile provin din cheltuieli și sunt fără TVA; sold inițial necompletat.']);
  foaie.addRow([]);
  foaie.addRow(['Data', 'Tip', 'Document', 'Partener', 'Încasare', 'Plată']).font = { bold: true };

  for (const r of randuri) {
    foaie.addRow([
      dataSaga(r.data),
      r.tip === 'incasare' ? 'Încasare' : 'Plată',
      r.document,
      r.partener,
      r.tip === 'incasare' ? r.suma : null,
      r.tip === 'plata' ? r.suma : null,
    ]);
  }

  foaie.addRow(['', '', '', 'Total', totalIncasari, totalPlati]).font = { bold: true };

  foaie.getColumn(3).width = 40;
  foaie.getColumn(4).width = 30;
  foaie.getColumn(5).numFmt = FORMAT_NUMERIC;
  foaie.getColumn(6).numFmt = FORMAT_NUMERIC;

  return Buffer.from(await wb.xlsx.writeBuffer());
}
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot (inclusiv testele existente pentru saga — exportul lui `dataSaga` nu schimbă comportamentul).

- [ ] **Step 5: Commit**

```bash
git add lib/export/saga.ts lib/export/registru-excel.ts lib/export/registru-excel.test.ts
git commit -m "Registrul de casă în Excel pentru pachetul contabil"
```

---

### Task 3: API-ul pachetului (ZIP)

**Files:**
- Modify: `package.json` (declară jszip) + `package-lock.json` (prin npm install)
- Create: `app/api/pachet-contabil/route.ts`
- Test: `app/api/pachet-contabil/route.test.ts`

**Interfaces:**
- Consumes: `miscariLuna` (Task 1); `genereazaRegistruExcel` (Task 2); `genereazaSagaXml` din `lib/export/saga.ts` (există; `FacturaEmisa` e compatibil structural cu `FacturaExtrasa`); `citesteFacturi`/`citesteCheltuieli` + env `CALE_FACTURI`/`CALE_CHELTUIELI` (există); `jszip`.
- Produces: `GET /api/pachet-contabil?luna=YYYY-MM` → 200 ZIP (`facturi-emise-saga-<luna>.xml` dacă există emise, `registru-casa-<luna>.xlsx` dacă există mișcări); 400 lună lipsă/invalidă; 404 lună fără nimic; 500 fișier corupt.

- [ ] **Step 1: Declară jszip**

În `package.json`, în `dependencies`, adaugă (ordine alfabetică, după `fast-xml-parser`):

```json
    "jszip": "^3.10.1",
```

Run: `npm install`
Expected: fără download nou (jszip 3.10.1 e deja pe disc via exceljs), lock-ul se actualizează.

- [ ] **Step 2: Scrie testele care pică**

```ts
// app/api/pachet-contabil/route.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import type { FacturaExtrasa } from '../../../lib/types';
import { marcheazaIncasata, salveazaFactura } from '../../../lib/server/facturi-stocate';
import { salveazaCheltuiala } from '../../../lib/server/cheltuieli-stocate';
import { GET } from './route';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '42',
  dataEmitere: '2026-06-15',
  dataScadenta: null,
  linii: [
    { descriere: 'Servicii', cantitate: 1, pretUnitar: 100, cotaTVA: 21, valoare: 100, tva: 21 },
  ],
  totaluriPerCota: [{ cota: 21, baza: 100, tva: 21 }],
  totalFaraTVA: 100,
  totalTVA: 21,
  total: 121,
  moneda: 'RON',
  incredereScazuta: [],
};

function cerere(query: string): Request {
  return new Request(`http://test/api/pachet-contabil${query}`);
}

let dosar: string;
let caleFacturi: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'pachet-test-'));
  caleFacturi = join(dosar, 'facturi.json');
  process.env.CALE_FACTURI = caleFacturi;
  process.env.CALE_CHELTUIELI = join(dosar, 'cheltuieli.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
  delete process.env.CALE_CHELTUIELI;
});

describe('GET /api/pachet-contabil', () => {
  it('fără parametrul luna → 400', async () => {
    expect((await GET(cerere(''))).status).toBe(400);
  });

  it.each([['2026-13'], ['2026-00'], ['iunie'], ['2026-6']])('luna invalidă %s → 400', async (luna) => {
    expect((await GET(cerere(`?luna=${luna}`))).status).toBe(400);
  });

  it('lună fără nicio mișcare → 404 cu mesaj', async () => {
    salveazaFactura(facturaTest); // emisă în iunie, cerem august
    const raspuns = await GET(cerere('?luna=2026-08'));
    expect(raspuns.status).toBe(404);
    expect((await raspuns.json()).eroare).toContain('2026-08');
  });

  it('lună cu emisă + încasare + plată → zip cu XML Saga și registru', async () => {
    const emisa = salveazaFactura(facturaTest);
    marcheazaIncasata(emisa.id, '2026-06-20');
    salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: 'DEDEMAN SRL',
      suma: 40,
      data: '2026-06-22',
    });

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    expect(raspuns.headers.get('Content-Type')).toBe('application/zip');
    expect(raspuns.headers.get('Content-Disposition')).toContain('pachet-contabil-2026-06.zip');

    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const nume = Object.keys(zip.files).sort();
    expect(nume).toEqual(['facturi-emise-saga-2026-06.xml', 'registru-casa-2026-06.xlsx']);
    const xml = await zip.file('facturi-emise-saga-2026-06.xml')!.async('string');
    expect(xml).toContain('FM 42');
    expect(xml).toContain('CLIENT SRL');
  });

  it('lună doar cu încasare (factura emisă în altă lună) → zip doar cu registrul', async () => {
    const emisa = salveazaFactura(facturaTest); // emisă în iunie
    marcheazaIncasata(emisa.id, '2026-07-03'); // încasată în iulie

    const raspuns = await GET(cerere('?luna=2026-07'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(['registru-casa-2026-07.xlsx']);
  });

  it('fișier de facturi corupt → 500', async () => {
    writeFileSync(caleFacturi, 'nu e json', 'utf-8');
    expect((await GET(cerere('?luna=2026-06'))).status).toBe(500);
  });
});
```

- [ ] **Step 3: Rulează testele — trebuie să pice**

Run: `npx vitest run app/api/pachet-contabil/route.test.ts`
Expected: FAIL — modulul `./route` nu există.

- [ ] **Step 4: Implementează**

```ts
// app/api/pachet-contabil/route.ts
import { NextResponse } from 'next/server';
import JSZip from 'jszip';
import { z } from 'zod';
import { citesteFacturi } from '../../../lib/server/facturi-stocate';
import { citesteCheltuieli } from '../../../lib/server/cheltuieli-stocate';
import { miscariLuna } from '../../../lib/pachet-contabil';
import { genereazaSagaXml } from '../../../lib/export/saga';
import { genereazaRegistruExcel } from '../../../lib/export/registru-excel';

const LunaSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export async function GET(cerere: Request): Promise<Response> {
  const parsat = LunaSchema.safeParse(new URL(cerere.url).searchParams.get('luna'));
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Lună invalidă: aștept ?luna=YYYY-MM' }, { status: 400 });
  }
  const luna = parsat.data;

  let miscari;
  try {
    miscari = miscariLuna(citesteFacturi(), citesteCheltuieli(), luna);
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea datelor a eșuat' },
      { status: 500 },
    );
  }

  if (miscari.emiseInLuna.length === 0 && miscari.randuriRegistru.length === 0) {
    return NextResponse.json({ eroare: `Nicio mișcare în luna ${luna}.` }, { status: 404 });
  }

  const zip = new JSZip();
  if (miscari.emiseInLuna.length > 0) {
    zip.file(`facturi-emise-saga-${luna}.xml`, genereazaSagaXml(miscari.emiseInLuna));
  }
  if (miscari.randuriRegistru.length > 0) {
    zip.file(
      `registru-casa-${luna}.xlsx`,
      await genereazaRegistruExcel(
        miscari.randuriRegistru,
        miscari.totalIncasari,
        miscari.totalPlati,
        luna,
      ),
    );
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="pachet-contabil-${luna}.zip"`,
    },
  });
}
```

- [ ] **Step 5: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json app/api/pachet-contabil
git commit -m "API pachet contabil: ZIP cu XML Saga și registrul de casă pe lună"
```

---

### Task 4: Butonul pe /cash-flow + README

**Files:**
- Modify: `app/cash-flow/page.tsx`
- Modify: `app/globals.css` (clase noi la final)
- Modify: `README.md`

**Interfaces:**
- Consumes: `GET /api/pachet-contabil?luna=YYYY-MM` (Task 3); clasele CSS existente (`avertisment`, `eticheta` din `.cifra`).
- Produces: secțiune „Pachetul pentru contabil" pe `/cash-flow`. Fără teste de componentă — verificare manuală la Step 3.

- [ ] **Step 1: Modifică pagina**

În `app/cash-flow/page.tsx`:

1. Helper nou, sub funcția `azi()` (constructorul cu (an, lună, zi) evită capcana lunilor scurte la final de lună):

```tsx
function lunaTrecuta(): string {
  const acum = new Date();
  const d = new Date(acum.getFullYear(), acum.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
```

2. Stare nouă, lângă `const [eroare, setEroare] = useState<string | null>(null);`:

```tsx
  const [lunaPachet, setLunaPachet] = useState(lunaTrecuta());
```

3. Funcție nouă, după `marcheaza`:

```tsx
  async function descarcaPachet() {
    try {
      const r = await fetch(`/api/pachet-contabil?luna=${lunaPachet}`);
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setEroare(null);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pachet-contabil-${lunaPachet}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }
```

4. În JSX, imediat după `</div>`-ul care închide `className="cifre-cash"`:

```tsx
      <div className="pachet-contabil">
        <span className="eticheta">Pachetul pentru contabil</span>
        <input
          type="month"
          aria-label="Luna pachetului"
          value={lunaPachet}
          onChange={(e) => setLunaPachet(e.target.value)}
        />
        <button type="button" onClick={descarcaPachet} disabled={!lunaPachet}>
          Descarcă pachetul pentru contabil (Saga)
        </button>
      </div>
```

- [ ] **Step 2: Stilurile, la finalul `app/globals.css`**

```css
/* Pachetul pentru contabil: o linie — lună + buton de descărcare. */
.pachet-contabil {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  background: var(--coala);
  border: 1px solid var(--linie-tare);
  padding: 12px 16px;
  margin-bottom: 24px;
}

.pachet-contabil .eticheta {
  font-size: 13px;
  color: var(--cerneala-slaba);
}

.pachet-contabil input[type='month'] {
  padding: 6px 8px;
  border: 1px solid var(--linie-tare);
  background: var(--coala);
  color: var(--cerneala);
}
```

- [ ] **Step 3: Verificare manuală end-to-end**

Run: `npm run dev`, apoi:
1. Emite o factură, marcheaz-o încasată azi, adaugă o cheltuială pe luna curentă (din `/proiecte`).
2. Pe `/cash-flow`, selectorul arată implicit luna trecută; alege luna curentă → „Descarcă" → primești `pachet-contabil-YYYY-MM.zip` cu XML-ul Saga și registrul Excel; deschide Excel-ul — încasarea și plata sunt acolo, cu totaluri.
3. Alege o lună goală → nu se descarcă nimic, apare „Nicio mișcare în luna …".

Expected: toate cele 3 comportamente, fără erori în consolă.

- [ ] **Step 4: README**

În `README.md`, la finalul listei „Ce face acum (MVP)":

```markdown
- Pachetul lunar pentru contabil: ZIP cu XML Saga (facturile emise) și
  registrul de casă (Excel), descărcat de pe pagina de cash-flow
```

Și din „Urmează (din spec)" șterge rândul:

```markdown
- Pachet lunar pentru contabil (Saga XML — generatorul există deja în lib/export)
```

- [ ] **Step 5: Rulează toată suita + lint + build**

Run: `npx vitest run && npm run lint && npm run build`
Expected: teste PASS, lint curat, build ok.

- [ ] **Step 6: Commit**

```bash
git add app/cash-flow/page.tsx app/globals.css README.md
git commit -m "Butonul de descărcare a pachetului pentru contabil pe cash-flow"
```
