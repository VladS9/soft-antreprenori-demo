# Cont de vânzare pe produs — Plan de implementare

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produsele au un cont de vânzare opțional (704/707), emiterea salvează legătura linie→produs pe factură, iar pachetul contabil emite `<Cont>` pe liniile facturilor de ieșire — Saga le validează fără completări manuale.

**Architecture:** Două câmpuri noi cu `.default(null)` (compat cu datele de pe disc): `Produs.contVanzare` și `FacturaEmisa.produseLinii`. `salveazaFactura` primește al treilea parametru opțional. `genereazaSagaXml` primește parametru opțional `conturi` (additiv — semnătura veche rămâne validă, modelul partajat neatins). Pachetul face lookup produs→cont la generarea ieșirilor.

**Tech Stack:** Next.js 16.2.10, Zod 4, Vitest 4. Zero dependențe noi.

## Global Constraints

- TDD obligatoriu: test roșu întâi. Cod, identificatori, mesaje commit, texte UI în **română**.
- Spec: `docs/superpowers/specs/2026-07-10-cont-vanzare-design.md`.
- Rulare teste: `npx vitest run`. Nicio dependență nouă.
- Modelele partajate `FacturaExtrasaSchema`/`LinieFacturaSchema` NU se modifică; `genereazaSagaXml` se extinde doar additiv (parametru opțional).
- Compat: `.default(null)` pe ambele câmpuri noi — datele vechi de pe disc trec validarea; `npx tsc --noEmit` curat (helper-ele de test care construiesc literal `Produs`/`FacturaEmisa` primesc câmpurile noi).
- Lookup ratat (linie fără produs, produs șters, produs fără cont) → fără `<Cont>`, comportamentul de azi; niciodată eroare.
- `date/` e în `.gitignore`.

---

### Task 1: Modelele + salvarea legăturii pe factură

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/server/facturi-stocate.ts`
- Modify (compat typecheck): `lib/cash-flow.test.ts`, `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts` (helper-ele `factura()`); `lib/stocuri.test.ts` (helper-ul `produs()`); apelurile `salveazaProdus({...})` din `app/api/produse/route.test.ts`, `app/api/miscari-stoc/route.test.ts`, `app/api/emite/route.test.ts`
- Test: `lib/server/facturi-stocate.test.ts` (completări)

**Interfaces:**
- Consumes: nimic nou.
- Produces:
  - `Produs.contVanzare: string | null`, Zod `.default(null)`
  - `FacturaEmisa.produseLinii: (string | null)[] | null`, Zod
    `z.array(z.string().nullable()).nullable().default(null)`
  - `salveazaFactura(f: FacturaExtrasa, proiect: string | null = null, produseLinii: (string | null)[] | null = null): FacturaEmisa`

- [ ] **Step 1: Adaugă testele care pică**

În `lib/server/facturi-stocate.test.ts`, în `describe('salveazaFactura')`:

```ts
  it('fără produseLinii → null', () => {
    expect(salveazaFactura(facturaTest).produseLinii).toBeNull();
  });

  it('cu produseLinii → salvate și citite înapoi', () => {
    salveazaFactura(facturaTest, null, ['produs-1']);
    expect(citesteFacturi()[0].produseLinii).toEqual(['produs-1']);
  });

  it('facturi vechi fără câmpul produseLinii se citesc cu null', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].produseLinii;
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({ ...emisa, produseLinii: null });
  });
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/facturi-stocate.test.ts`
Expected: FAIL — `produseLinii` nu există pe tip/schemă.

- [ ] **Step 3: Implementează**

În `lib/types.ts`:
- în `ProdusSchema`, după `pragAlerta`:

```ts
  contVanzare: z.string().nullable().default(null),
```

- în `FacturaEmisaSchema`, după `spv`:

```ts
  produseLinii: z.array(z.string().nullable()).nullable().default(null),
```

În `lib/server/facturi-stocate.ts`, `salveazaFactura` devine:

```ts
export function salveazaFactura(
  f: FacturaExtrasa,
  proiect: string | null = null,
  produseLinii: (string | null)[] | null = null,
): FacturaEmisa {
  const facturi = citesteFacturi(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const emisa: FacturaEmisa = {
    ...f,
    id: randomUUID(),
    dataIncasarii: null,
    proiect,
    spv: { stare: 'netrimisa', idIncarcare: null, mesaj: null },
    produseLinii,
  };
  facturi.push(emisa);
  scrieColectie(caleFisier(), facturi);
  return emisa;
}
```

Compat typecheck — adaugă în literalele existente:
- `factura()` din `lib/cash-flow.test.ts`, `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts`: `produseLinii: null,` (lângă `spv`)
- `produs()` din `lib/stocuri.test.ts`: `contVanzare: null,`
- apelurile `salveazaProdus({ … })` din `app/api/produse/route.test.ts`, `app/api/miscari-stoc/route.test.ts`, `app/api/emite/route.test.ts`: `contVanzare: null,` în obiect (bodyValid-ul de POST din produse NU — e body de API, îl tratează Task 3)
- dacă `npx tsc --noEmit` mai găsește literale rămase, corectează-le la fel

- [ ] **Step 4: Rulează toată suita + typecheck — trebuie să treacă**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS tot, typecheck curat.

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/server/facturi-stocate.ts lib/server/facturi-stocate.test.ts lib/cash-flow.test.ts lib/proiecte.test.ts lib/pachet-contabil.test.ts lib/stocuri.test.ts app/api/produse/route.test.ts app/api/miscari-stoc/route.test.ts app/api/emite/route.test.ts
git commit -m "Cont de vânzare pe produs și legătura linie-produs salvată pe factură"
```

---

### Task 2: `<Cont>` în generatorul Saga

**Files:**
- Modify: `lib/export/saga.ts`
- Test: `lib/export/saga.test.ts` (completări)

**Interfaces:**
- Consumes: nimic nou.
- Produces: `genereazaSagaXml(facturi: FacturaExtrasa[], conturi?: (string | null)[]): string` — `conturi[i]` = contul liniei i (pentru cazul cu O factură per apel, cum îl folosește pachetul); linie cu cont non-null → `<Cont>…</Cont>` imediat după `<TVA>`; fără parametru sau cont null → XML identic cu azi.

- [ ] **Step 1: Adaugă testele care pică**

În `lib/export/saga.test.ts`, în `describe('genereazaSagaXml')`:

```ts
  it('cu conturi → element Cont pe liniile care îl au', () => {
    const xml = genereazaSagaXml([FACTURA], ['704', null]);
    const linii = new XMLParser().parse(xml).Facturi.Factura.Detalii.Continut.Linie;
    expect(linii[0].Cont).toBe(704);
    expect(linii[1].Cont).toBeUndefined();
  });

  it('fără conturi → XML identic cu comportamentul vechi (fără Cont)', () => {
    const xml = genereazaSagaXml([FACTURA]);
    expect(xml).not.toContain('<Cont>');
  });
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/export/saga.test.ts`
Expected: FAIL — al doilea argument nu există.

- [ ] **Step 3: Implementează**

În `lib/export/saga.ts`, semnătura și bucla de linii devin:

```ts
export function genereazaSagaXml(
  facturi: FacturaExtrasa[],
  conturi?: (string | null)[],
): string {
```

iar în interiorul `map`-ului de linii, după `el('TVA', l.tva),` (înainte de `'</Linie>'`):

```ts
          ...(conturi?.[i] ? [el('Cont', conturi[i] as string)] : []),
```

(bucla are deja indexul `i` din `map((l, i) => …)`.)

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot (apelurile existente cu un singur argument rămân valide).

- [ ] **Step 5: Commit**

```bash
git add lib/export/saga.ts lib/export/saga.test.ts
git commit -m "Generatorul Saga acceptă conturi pe linii"
```

---

### Task 3: API — emiterea salvează legătura, produsele acceptă cont, pachetul emite Cont

**Files:**
- Modify: `app/api/emite/route.ts`
- Modify: `app/api/produse/route.ts`
- Modify: `app/api/pachet-contabil/route.ts`
- Test: completări în `app/api/emite/route.test.ts`, `app/api/produse/route.test.ts`, `app/api/pachet-contabil/route.test.ts`

**Interfaces:**
- Consumes: `salveazaFactura(f, proiect, produseLinii)` (Task 1); `genereazaSagaXml(facturi, conturi?)` (Task 2); `citesteProduse` (există).
- Produces: emiterea persistă `produseLinii` pe factură; `POST /api/produse` acceptă `contVanzare` opțional (trim, normalizat la null pe gol/absent); ieșirile din pachet au `<Cont>` unde produsul liniei are `contVanzare`.

- [ ] **Step 1: Adaugă testele care pică**

`app/api/emite/route.test.ts`, în `describe('POST /api/emite')`:

```ts
  it('produseLinii se salvează pe factura emisă', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: null });
    await POST(cerere({ factura, produseLinii: [p.id] }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].produseLinii).toEqual([p.id]);
  });
```

`app/api/produse/route.test.ts`, în `describe('GET/POST /api/produse')`:

```ts
  it('contVanzare se salvează; absent sau gol → null', async () => {
    const cuCont = await (await POST(cerere('POST', { ...bodyValid, contVanzare: '704' }))).json();
    expect(cuCont.produs.contVanzare).toBe('704');
    const faraCont = await (await POST(cerere('POST', { ...bodyValid, nume: 'Alt produs' }))).json();
    expect(faraCont.produs.contVanzare).toBeNull();
    const gol = await (await POST(cerere('POST', { ...bodyValid, nume: 'Al treilea', contVanzare: '  ' }))).json();
    expect(gol.produs.contVanzare).toBeNull();
  });
```

`app/api/pachet-contabil/route.test.ts`, în `describe('GET /api/pachet-contabil')` (importă și `salveazaProdus` din `../../../lib/server/produse-stocate`, plus `CALE_PRODUSE` în beforeEach/afterEach ca la celelalte env-uri):

```ts
  it('factura cu produs cu cont de vânzare → linia din XML are Cont', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: '704' });
    salveazaFactura(facturaTest, null, [p.id]);

    const raspuns = await GET(cerere('?luna=2026-06'));
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).toContain('<Cont>704</Cont>');
  });

  it('produs fără cont sau șters → linia rămâne fără Cont', async () => {
    salveazaFactura(facturaTest, null, ['produs-sters']);
    const raspuns = await GET(cerere('?luna=2026-06'));
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).not.toContain('<Cont>');
  });
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run app/api/emite/route.test.ts app/api/produse/route.test.ts app/api/pachet-contabil/route.test.ts`
Expected: FAIL pe cele 4 teste noi.

- [ ] **Step 3: Implementează**

`app/api/emite/route.ts` — apelul de salvare devine:

```ts
    salveazaFactura(f, proiect, produseLinii);
```

(variabila `produseLinii` există deja în handler, validată; e `null` când lipsește.)

`app/api/produse/route.ts` — `PostSchema` primește:

```ts
  contVanzare: z.string().trim().optional().nullable(),
```

iar la salvare normalizăm golul:

```ts
    const produs = salveazaProdus({
      ...parsat.data,
      contVanzare: parsat.data.contVanzare?.trim() || null,
    });
    return NextResponse.json({ produs }, { status: 201 });
```

(înlocuiește apelul existent `salveazaProdus(parsat.data)` din blocul `try`, păstrând guard-ul de nume duplicat de dinainte.)

`app/api/pachet-contabil/route.ts` — importă `citesteProduse`:

```ts
import { citesteProduse } from '../../../lib/server/produse-stocate';
```

citește produsele o dată, lângă celelalte citiri (în același `try` cu `citesteFacturi`/`citesteCheltuieli`):

```ts
    produse = citesteProduse();
```

(declară `let facturi, cheltuieli, produse;`) și construiește harta înainte de bucla de ieșiri:

```ts
  const contProdus = new Map(produse.map((p) => [p.id, p.contVanzare]));
```

bucla de ieșiri devine:

```ts
  for (const f of miscari.emiseInLuna) {
    const conturi = f.produseLinii?.map((id) => (id ? (contProdus.get(id) ?? null) : null));
    zip.file(numeFisierSaga(f), genereazaSagaXml([f], conturi));
  }
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 5: Commit**

```bash
git add app/api/emite/route.ts app/api/emite/route.test.ts app/api/produse/route.ts app/api/produse/route.test.ts app/api/pachet-contabil/route.ts app/api/pachet-contabil/route.test.ts
git commit -m "Emiterea păstrează produsele liniilor, iar pachetul emite Cont pe ieșiri"
```

---

### Task 4: UI stocuri + verificare

**Files:**
- Modify: `app/stocuri/page.tsx`

**Interfaces:**
- Consumes: `POST /api/produse` cu `contVanzare` (Task 3).
- Produces: câmp „Cont vânzare (opțional)" în formularul de produs + coloană „Cont" în tabel. Verificare manuală la Step 2.

- [ ] **Step 1: Modifică pagina**

În `app/stocuri/page.tsx`:

1. `interface FormProdus` primește:

```tsx
  contVanzare: string;
```

2. `PRODUS_GOL` devine:

```tsx
const PRODUS_GOL: FormProdus = { nume: '', cod: '', pretUnitar: '', cotaTVA: 21, pragAlerta: '', contVanzare: '' };
```

3. În `adaugaProdus`, body-ul primește:

```tsx
          contVanzare: formProdus.contVanzare.trim() || null,
```

4. În formularul de produs, după label-ul „Prag alertă (opțional)":

```tsx
        <label>
          Cont vânzare (opțional)
          <input
            value={formProdus.contVanzare}
            onChange={(e) => setFormProdus({ ...formProdus, contVanzare: e.target.value })}
            placeholder="704 servicii / 707 mărfuri"
            title="Contul de venit din Saga — îl confirmă contabilul"
          />
        </label>
```

5. În `<thead>`-ul tabelului, după `<th className="num">Prag</th>`:

```tsx
              <th>Cont</th>
```

6. În rândul produsului, după celula de prag:

```tsx
                    <td>{p.contVanzare ?? '—'}</td>
```

7. Rândul de stare goală: `colSpan={5}` devine `colSpan={6}`.

- [ ] **Step 2: Verificare manuală end-to-end**

Run: `npm run dev`, apoi:
1. `/stocuri`: adaugă produs cu cont `704` → coloana Cont îl arată; produs fără → „—".
2. Emitere: alege produsul pe linie din datalist → emite.
3. `/cash-flow` → descarcă pachetul lunii → XML-ul de ieșire conține `<Cont>704</Cont>` pe linia produsului.

Expected: toate cele 3, fără erori în consolă.

- [ ] **Step 3: Rulează toată suita + lint + build**

Run: `npx vitest run && npm run lint && npm run build`
Expected: teste PASS, lint curat, build ok.

- [ ] **Step 4: Commit**

```bash
git add app/stocuri/page.tsx
git commit -m "Câmpul de cont de vânzare pe produs în pagina de stocuri"
```
