# Facturile primite în pachetul contabil — Plan de implementare

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cheltuielile importate din XML e-Factura păstrează UBL-ul original pe disc, iar pachetul lunar include facturile de intrare convertite în format Saga.

**Architecture:** Câmp `areXml` pe `Cheltuiala` (default false — compat). Modul nou `lib/server/facturi-primite.ts` stochează UBL-urile ca fișiere (`date/facturi-primite/<id>.xml`). `POST /api/cheltuieli` validează XML-ul cu `parseazaEFactura` înainte de orice scriere și face rollback dacă fișierul nu se poate scrie. Pachetul re-parsează UBL-urile lunii și generează XML Saga per factură primită — direcția Intrări e automată prin `FurnizorCIF` ≠ CIF-ul firmei.

**Tech Stack:** Next.js 16.2.10, Zod 4, fast-xml-parser (există), Vitest 4. Zero dependențe noi.

## Global Constraints

- TDD obligatoriu: test roșu întâi. Cod, identificatori, mesaje commit, texte UI în **română**.
- Spec: `docs/superpowers/specs/2026-07-10-facturi-primite-design.md`.
- Rulare teste: `npx vitest run`. Nicio dependență nouă.
- Env `DOSAR_FACTURI_PRIMITE` ?? `'date/facturi-primite'`, citit la fiecare apel.
- Scriere atomică temp+rename pentru fișierele XML.
- Validare completă ÎNAINTE de orice scriere; rollback la eșec parțial (fără cheltuială cu `areXml: true` și fișier lipsă).
- Pachetul NU se blochează pe un XML lipsă/corupt — factura respectivă e omisă din intrări, cheltuiala rămâne în registru.
- `date/` e în `.gitignore` — nu commitezi nimic din el.

---

### Task 1: Câmpul `areXml` + stocarea fișierelor primite

**Files:**
- Modify: `lib/types.ts` (un rând în `CheltuialaSchema`)
- Create: `lib/server/facturi-primite.ts`
- Modify (compat typecheck — helper-ele construiesc `Cheltuiala`/`Omit<Cheltuiala,'id'>` literal): `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts`, `lib/server/cheltuieli-stocate.test.ts`, `app/api/proiecte/route.test.ts`
- Test: `lib/server/facturi-primite.test.ts` (nou) + completare în `lib/server/cheltuieli-stocate.test.ts`

**Interfaces:**
- Consumes: nimic nou.
- Produces:
  - `Cheltuiala.areXml: boolean` cu Zod `.default(false)` (înregistrările vechi de pe disc trec validarea cu `false`)
  - `salveazaXmlPrimit(idCheltuiala: string, xml: string): void`
  - `citesteXmlPrimit(idCheltuiala: string): string | null` — `null` dacă fișierul lipsește
  - `stergeXmlPrimit(idCheltuiala: string): void` — idempotent

- [ ] **Step 1: Scrie testele care pică**

```ts
// lib/server/facturi-primite.test.ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { citesteXmlPrimit, salveazaXmlPrimit, stergeXmlPrimit } from './facturi-primite';

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'facturi-primite-test-'));
  process.env.DOSAR_FACTURI_PRIMITE = join(dosar, 'facturi-primite');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.DOSAR_FACTURI_PRIMITE;
});

describe('facturi-primite', () => {
  it('round-trip: salvează și citește înapoi', () => {
    salveazaXmlPrimit('ch-1', '<Invoice>test</Invoice>');
    expect(citesteXmlPrimit('ch-1')).toBe('<Invoice>test</Invoice>');
  });

  it('fișier inexistent → null', () => {
    expect(citesteXmlPrimit('nu-exista')).toBeNull();
  });

  it('ștergerea elimină fișierul și e idempotentă', () => {
    salveazaXmlPrimit('ch-2', '<Invoice/>');
    stergeXmlPrimit('ch-2');
    expect(citesteXmlPrimit('ch-2')).toBeNull();
    expect(() => stergeXmlPrimit('ch-2')).not.toThrow();
  });
});
```

Și în `lib/server/cheltuieli-stocate.test.ts`, în `describe('cheltuieli-stocate')`:

```ts
  it('cheltuielile vechi fără câmpul areXml se citesc cu false', () => {
    const salvata = salveazaCheltuiala(cheltuialaTest);
    const brut = JSON.parse(readFileSync(process.env.CALE_CHELTUIELI as string, 'utf-8'));
    delete brut[0].areXml;
    writeFileSync(process.env.CALE_CHELTUIELI as string, JSON.stringify(brut), 'utf-8');
    expect(citesteCheltuieli()[0]).toEqual({ ...salvata, areXml: false });
  });
```

(importă `readFileSync`, `writeFileSync` din `node:fs` lângă importurile existente ale fișierului).

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/facturi-primite.test.ts lib/server/cheltuieli-stocate.test.ts`
Expected: FAIL — modulul `./facturi-primite` nu există; testul de compat pică (câmpul `areXml` nu există în schemă).

- [ ] **Step 3: Implementează**

În `lib/types.ts`, în `CheltuialaSchema`, după `data: z.string(),`:

```ts
  areXml: z.boolean().default(false),
```

```ts
// lib/server/facturi-primite.ts
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function dosar(): string {
  return process.env.DOSAR_FACTURI_PRIMITE ?? 'date/facturi-primite';
}

function cale(idCheltuiala: string): string {
  return join(dosar(), `${idCheltuiala}.xml`);
}

export function salveazaXmlPrimit(idCheltuiala: string, xml: string): void {
  mkdirSync(dosar(), { recursive: true });
  const temp = `${cale(idCheltuiala)}.tmp`;
  writeFileSync(temp, xml, 'utf-8');
  renameSync(temp, cale(idCheltuiala));
}

export function citesteXmlPrimit(idCheltuiala: string): string | null {
  const c = cale(idCheltuiala);
  return existsSync(c) ? readFileSync(c, 'utf-8') : null;
}

export function stergeXmlPrimit(idCheltuiala: string): void {
  rmSync(cale(idCheltuiala), { force: true });
}
```

Compat typecheck — adaugă `areXml: false,` în obiectele care construiesc cheltuieli literal:
- `lib/proiecte.test.ts` — helper-ul `cheltuiala()` (lângă `data:`)
- `lib/pachet-contabil.test.ts` — helper-ul `cheltuiala()`
- `lib/server/cheltuieli-stocate.test.ts` — obiectul `cheltuialaTest`
- `app/api/proiecte/route.test.ts` — cele două apeluri `salveazaCheltuiala({ proiect: …, descriere: …, furnizor: null, suma: 1, data: '2026-07-09' })` primesc și `areXml: false`

- [ ] **Step 4: Rulează toată suita + typecheck — trebuie să treacă**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS tot, typecheck curat. (Notă: `POST /api/cheltuieli` și `POST /api/emite`→`salveazaCheltuiala` nu construiesc literal `Cheltuiala` — doar `Omit<Cheltuiala,'id'>` din `parsat.data`; dacă tsc se plânge acolo de `areXml` lipsă, adaugă `areXml: false` explicit la apelul `salveazaCheltuiala(parsat.data)` din `app/api/cheltuieli/route.ts` — devine `salveazaCheltuiala({ ...parsat.data, areXml: false })` temporar; Task 2 îl rescrie oricum.)

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/server/facturi-primite.ts lib/server/facturi-primite.test.ts lib/server/cheltuieli-stocate.test.ts lib/proiecte.test.ts lib/pachet-contabil.test.ts app/api/proiecte/route.test.ts app/api/cheltuieli/route.ts
git commit -m "Stocarea XML-urilor e-Factura primite și câmpul areXml pe cheltuieli"
```

(include `app/api/cheltuieli/route.ts` doar dacă a fost atins la Step 4.)

---

### Task 2: POST/DELETE cheltuieli cu XML

**Files:**
- Modify: `app/api/cheltuieli/route.ts`
- Test: `app/api/cheltuieli/route.test.ts` (completări)

**Interfaces:**
- Consumes: `salveazaXmlPrimit`, `stergeXmlPrimit` (Task 1); `parseazaEFactura` din `lib/import/efactura` (există); `genereazaEFacturaXml` din `lib/export/efactura-xml` (există, doar în teste).
- Produces: `POST /api/cheltuieli` acceptă `xml: z.string().optional()` — XML invalid → 400 fără nicio scriere; valid → cheltuială cu `areXml: true` + fișier pe disc; eșec la scrierea fișierului → rollback cheltuială + 500. `DELETE` șterge și fișierul XML (după validarea existenței cheltuielii).

- [ ] **Step 1: Adaugă testele care pică**

În `app/api/cheltuieli/route.test.ts`: importurile noi lângă cele existente:

```ts
import type { FacturaExtrasa } from '../../../lib/types';
import { genereazaEFacturaXml } from '../../../lib/export/efactura-xml';
import { citesteXmlPrimit } from '../../../lib/server/facturi-primite';
```

În `beforeEach`, după linia cu `CALE_CHELTUIELI`:

```ts
  process.env.DOSAR_FACTURI_PRIMITE = join(dosar, 'facturi-primite');
```

În `afterEach`:

```ts
  delete process.env.DOSAR_FACTURI_PRIMITE;
```

Fixture UBL (după `bodyValid`):

```ts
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
const xmlValid = () => genereazaEFacturaXml(facturaPrimita);
```

Teste noi în `describe('POST /api/cheltuieli')`:

```ts
  it('cu XML valid → areXml true și fișierul salvat pe disc', async () => {
    const raspuns = await POST(cerere('POST', { ...bodyValid, xml: xmlValid() }));
    expect(raspuns.status).toBe(201);
    const { cheltuiala } = await raspuns.json();
    expect(cheltuiala.areXml).toBe(true);
    expect(citesteXmlPrimit(cheltuiala.id)).toContain('CIUS-RO');
  });

  it('cu XML invalid → 400 și nimic salvat', async () => {
    const raspuns = await POST(cerere('POST', { ...bodyValid, xml: '<nu-e-factura/>' }));
    expect(raspuns.status).toBe(400);
    expect((await (await GET()).json()).cheltuieli).toEqual([]);
  });

  it('fără XML → areXml false, comportament neschimbat', async () => {
    const raspuns = await POST(cerere('POST', bodyValid));
    expect((await raspuns.json()).cheltuiala.areXml).toBe(false);
  });
```

Și în `describe('DELETE /api/cheltuieli')`:

```ts
  it('ștergerea cheltuielii șterge și XML-ul de pe disc', async () => {
    const { cheltuiala } = await (await POST(cerere('POST', { ...bodyValid, xml: xmlValid() }))).json();
    expect(citesteXmlPrimit(cheltuiala.id)).not.toBeNull();
    await DELETE(cerere('DELETE', { id: cheltuiala.id }));
    expect(citesteXmlPrimit(cheltuiala.id)).toBeNull();
  });
```

- [ ] **Step 2: Rulează testele — cele noi trebuie să pice**

Run: `npx vitest run app/api/cheltuieli/route.test.ts`
Expected: FAIL — `xml` e refuzat sau ignorat de handler (primul test pică pe `areXml === true`).

- [ ] **Step 3: Modifică handler-ul**

În `app/api/cheltuieli/route.ts`, importuri noi:

```ts
import { salveazaXmlPrimit, stergeXmlPrimit } from '../../../lib/server/facturi-primite';
import { parseazaEFactura } from '../../../lib/import/efactura';
```

`PostSchema` primește câmpul:

```ts
  xml: z.string().optional(),
```

Corpul `POST`, blocul `try` final devine:

```ts
  const { xml, ...date } = parsat.data;
  if (xml) {
    try {
      parseazaEFactura(xml); // validăm ÎNAINTE de orice scriere
    } catch {
      return NextResponse.json(
        { eroare: 'XML-ul nu a putut fi citit ca e-Factura. Cheltuiala nu a fost salvată.' },
        { status: 400 },
      );
    }
  }

  try {
    const cheltuiala = salveazaCheltuiala({ ...date, areXml: Boolean(xml) });
    if (xml) {
      try {
        salveazaXmlPrimit(cheltuiala.id, xml);
      } catch (e) {
        // fără cheltuială-fantomă cu areXml true și fișier lipsă
        stergeCheltuiala(cheltuiala.id);
        return NextResponse.json(
          { eroare: mesajEroare(e, 'Salvarea fișierului XML a eșuat') },
          { status: 500 },
        );
      }
    }
    return NextResponse.json({ cheltuiala }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Salvarea cheltuielii a eșuat') },
      { status: 500 },
    );
  }
```

În `DELETE`, după `stergeCheltuiala(parsat.data.id);` (care aruncă `CheltuialaInexistenta` pe id necunoscut — deci fișierul se șterge doar pentru id-uri reale, generate de noi):

```ts
    stergeXmlPrimit(parsat.data.id);
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 5: Commit**

```bash
git add app/api/cheltuieli/route.ts app/api/cheltuieli/route.test.ts
git commit -m "Cheltuielile din XML e-Factura păstrează fișierul original, cu rollback"
```

---

### Task 3: Intrările în pachetul contabil

**Files:**
- Modify: `app/api/pachet-contabil/route.ts`
- Test: `app/api/pachet-contabil/route.test.ts` (completări)

**Interfaces:**
- Consumes: `citesteXmlPrimit` (Task 1); `parseazaEFactura` (există); `genereazaSagaXml`, `dataSaga` (există); `salveazaCheltuiala` cu `areXml` (Task 1) + `salveazaXmlPrimit` (Task 1, în teste).
- Produces: ZIP-ul conține și `F_<cifFurnizorFaraRO>_<nr>_<data>.xml` pentru fiecare cheltuială a lunii cu `areXml` și fișier citibil; fișier lipsă sau XML neparsabil → intrarea e omisă, pachetul se generează normal.

- [ ] **Step 1: Adaugă testele care pică**

În `app/api/pachet-contabil/route.test.ts`: importurile noi:

```ts
import { genereazaEFacturaXml } from '../../../lib/export/efactura-xml';
import { salveazaXmlPrimit } from '../../../lib/server/facturi-primite';
```

În `beforeEach`, după `CALE_CHELTUIELI`:

```ts
  process.env.DOSAR_FACTURI_PRIMITE = join(dosar, 'facturi-primite');
```

În `afterEach`:

```ts
  delete process.env.DOSAR_FACTURI_PRIMITE;
```

Fixture după `facturaTest` (furnizor extern — CIF diferit de al firmei):

```ts
const facturaPrimita = {
  ...facturaTest,
  furnizor: { nume: 'DEDEMAN SRL', cui: 'RO18547290' },
  client: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  serie: 'DED',
  numar: '778',
  dataEmitere: '2026-06-22',
};
```

Teste noi în `describe('GET /api/pachet-contabil')`:

```ts
  it('cheltuiala cu XML intră în pachet ca factură de intrare în format Saga', async () => {
    const emisa = salveazaFactura(facturaTest);
    marcheazaIncasata(emisa.id, '2026-06-20');
    const cheltuiala = salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: 'DEDEMAN SRL',
      suma: 350.5,
      data: '2026-06-22',
      areXml: true,
    });
    salveazaXmlPrimit(cheltuiala.id, genereazaEFacturaXml(facturaPrimita));

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const nume = Object.keys(zip.files).sort();
    expect(nume).toContain('F_18547290_DED-778_22.06.2026.xml');
    const xmlIntrare = await zip.file('F_18547290_DED-778_22.06.2026.xml')!.async('string');
    expect(xmlIntrare).toContain('<FurnizorCIF>RO18547290</FurnizorCIF>');
    expect(xmlIntrare).toContain('DED 778');
  });

  it('cheltuială cu areXml dar fără fișier pe disc → omisă, pachetul se generează', async () => {
    salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: null,
      suma: 40,
      data: '2026-06-22',
      areXml: true,
    });

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(['registru-casa-2026-06.xlsx']);
  });
```

Notă: celelalte apeluri `salveazaCheltuiala({...})` existente în fișier primesc `areXml: false` dacă typecheck-ul o cere (tipul `Omit<Cheltuiala,'id'>` include acum câmpul).

- [ ] **Step 2: Rulează testele — cele noi trebuie să pice**

Run: `npx vitest run app/api/pachet-contabil/route.test.ts`
Expected: FAIL — zip-ul nu conține fișierul de intrare.

- [ ] **Step 3: Modifică handler-ul**

În `app/api/pachet-contabil/route.ts`, importuri noi:

```ts
import { citesteXmlPrimit } from '../../../lib/server/facturi-primite';
import { parseazaEFactura } from '../../../lib/import/efactura';
import type { FacturaExtrasa } from '../../../lib/types';
```

Extrage numele de fișier într-un helper (înlocuiește duplicarea din bucla de ieșiri), deasupra funcției `GET`:

```ts
// Convenția Saga (verificată pe instalare reală): scanner-ul de import listează
// doar fișiere numite F_<codfiscal>_<numar>_<data>.xml.
function numeFisierSaga(f: FacturaExtrasa): string {
  const cif = f.furnizor.cui.trim().replace(/^ro/i, '');
  const numar = `${f.serie ? `${f.serie}-` : ''}${f.numar}`.replace(/[^\p{L}\p{N}-]/gu, '-');
  return `F_${cif}_${numar}_${dataSaga(f.dataEmitere)}.xml`;
}
```

Citirea datelor se mută în variabile reutilizabile — blocul `try` de citire devine:

```ts
  let facturi, cheltuieli;
  try {
    facturi = citesteFacturi();
    cheltuieli = citesteCheltuieli();
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea datelor a eșuat' },
      { status: 500 },
    );
  }
  const miscari = miscariLuna(facturi, cheltuieli, luna);
```

Bucla de ieșiri folosește helper-ul:

```ts
  for (const f of miscari.emiseInLuna) {
    zip.file(numeFisierSaga(f), genereazaSagaXml([f]));
  }
```

Și după ea, intrările:

```ts
  // Intrările: cheltuielile lunii cu XML e-Factura, convertite în format Saga.
  // FurnizorCIF ≠ CIF-ul firmei → Saga le importă automat în Intrări.
  for (const c of cheltuieli) {
    if (!c.areXml || !c.data.startsWith(luna)) continue;
    const xml = citesteXmlPrimit(c.id);
    if (!xml) continue; // fișier lipsă — cheltuiala rămâne doar în registru
    let facturaPrimita: FacturaExtrasa;
    try {
      facturaPrimita = parseazaEFactura(xml);
    } catch {
      continue; // XML necitibil — cheltuiala rămâne doar în registru
    }
    zip.file(numeFisierSaga(facturaPrimita), genereazaSagaXml([facturaPrimita]));
  }
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot (inclusiv testele vechi de pachet — numele ieșirilor nu se schimbă).

- [ ] **Step 5: Commit**

```bash
git add app/api/pachet-contabil/route.ts app/api/pachet-contabil/route.test.ts
git commit -m "Pachetul contabil include facturile primite în format Saga"
```

---

### Task 4: UI + README + verificare

**Files:**
- Modify: `app/proiecte/page.tsx`
- Modify: `README.md`

**Interfaces:**
- Consumes: `POST /api/cheltuieli` cu `xml` (Task 2).
- Produces: XML-ul urcat la „Din XML e-Factura" se trimite la salvarea cheltuielii; indicator „XML e-Factura atașat" în formular. Verificare manuală la Step 2.

- [ ] **Step 1: Modifică pagina**

În `app/proiecte/page.tsx`:

1. Stare nouă, lângă `const [form, setForm] = …`:

```tsx
  const [xmlPrimit, setXmlPrimit] = useState<string | null>(null);
```

2. În `preCompleteazaDinXml`, citește textul o singură dată și păstrează-l la succes — funcția devine:

```tsx
  async function preCompleteazaDinXml(fisier: File) {
    try {
      const text = await fisier.text();
      const r = await fetch('/api/cheltuieli/parseaza', {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml' },
        body: text,
      });
      const body = await r.json();
      if (!r.ok) {
        setEroare(body.eroare);
        return;
      }
      setEroare(null);
      setXmlPrimit(text);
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
```

3. În `adaugaCheltuiala`, body-ul include XML-ul iar succesul îl golește:

```tsx
        body: JSON.stringify({
          proiect,
          descriere: form.descriere.trim(),
          suma: Number(form.suma),
          data: form.data,
          furnizor: form.furnizor.trim() || null,
          ...(xmlPrimit ? { xml: xmlPrimit } : {}),
        }),
```

și după `setForm({ ...FORM_GOL, data: azi() });`:

```tsx
      setXmlPrimit(null);
```

4. În onClick-ul de expand al rândului (unde există deja `setForm({ ...FORM_GOL, data: azi() });`), adaugă:

```tsx
                          setXmlPrimit(null);
```

5. În `div.form-cheltuiala`, lângă butonul „Din XML e-Factura" (după label-ul `din-xml`):

```tsx
                          {xmlPrimit && <span className="eticheta">XML e-Factura atașat ✓</span>}
```

- [ ] **Step 2: Verificare manuală end-to-end**

Run: `npm run dev`, apoi:
1. Emite o factură (o folosim ca UBL de test: descarcă XML-ul).
2. `/proiecte` → proiect cu cheltuieli → „Din XML e-Factura" cu XML-ul descărcat → câmpurile se completează + apare „XML e-Factura atașat ✓" → Adaugă cheltuială.
3. Verifică pe disc: `date/facturi-primite/<id>.xml` există.
4. `/cash-flow` → descarcă pachetul lunii → ZIP-ul conține și `F_<cifFurnizor>_…` pentru intrare.
5. Șterge cheltuiala → fișierul dispare din `date/facturi-primite/`.
6. Cheltuială manuală (fără XML) → fără indicator, fără fișier, apare doar în registru.

Expected: toate cele 6, fără erori în consolă.

- [ ] **Step 3: README**

În `README.md`, actualizează rândul despre pachet din „Ce face acum (MVP)" în:

```markdown
- Pachetul lunar pentru contabil: ZIP cu XML Saga (facturile emise și cele
  primite din e-Factura) și registrul de casă (Excel), de pe pagina de
  cash-flow
```

- [ ] **Step 4: Rulează toată suita + lint + build**

Run: `npx vitest run && npm run lint && npm run build`
Expected: teste PASS, lint curat, build ok.

- [ ] **Step 5: Commit**

```bash
git add app/proiecte/page.tsx README.md
git commit -m "XML-ul e-Factura urcat la cheltuială se salvează și intră în pachet"
```
