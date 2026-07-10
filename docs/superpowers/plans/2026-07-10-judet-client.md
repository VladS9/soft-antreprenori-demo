# Județul clientului — Plan de implementare

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Câmp opțional „Județ" pe clientul facturii la emitere, persistat pe factura emisă și transmis ca `<ClientJudet>` în XML-urile Saga din pachetul contabil.

**Architecture:** `FacturaEmisa.judetClient` cu `.default(null)` (compat disc; modelul partajat neatins). `salveazaFactura` primește al 4-lea parametru opțional. `genereazaSagaXml` primește al 3-lea parametru opțional `judeteClienti` (aliniat cu array-ul de facturi) — additiv. UI: datalist static cu cele 42 de coduri de județ.

**Tech Stack:** Next.js 16.2.10, Zod 4, Vitest 4. Zero dependențe noi.

## Global Constraints

- TDD obligatoriu: test roșu întâi. Cod, identificatori, mesaje commit, texte UI în **română**.
- Spec: `docs/superpowers/specs/2026-07-10-judet-client-design.md`.
- Rulare teste: `npx vitest run`. Nicio dependență nouă.
- `FacturaExtrasaSchema` NU se modifică; `genereazaSagaXml` doar additiv.
- Cod județ: 1–2 litere (B = București), validat `z.string().trim().regex(/^[A-Za-z]{1,2}$/)`, stocat cu MAJUSCULE; gol/absent → null.
- Compat: helper-ele de test care construiesc `FacturaEmisa` literal primesc `judetClient: null`; `npx tsc --noEmit` curat.

---

### Task 1: Modelul + salvarea

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/server/facturi-stocate.ts`
- Modify (compat typecheck): helper-ele `factura()` din `lib/cash-flow.test.ts`, `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts`
- Test: `lib/server/facturi-stocate.test.ts` (completări)

**Interfaces:**
- Produces:
  - `FacturaEmisa.judetClient: string | null`, Zod `z.string().nullable().default(null)`
  - `salveazaFactura(f: FacturaExtrasa, proiect: string | null = null, produseLinii: (string | null)[] | null = null, judetClient: string | null = null): FacturaEmisa`

- [ ] **Step 1: Adaugă testele care pică**

În `lib/server/facturi-stocate.test.ts`, în `describe('salveazaFactura')`:

```ts
  it('fără judetClient → null; cu judetClient → salvat', () => {
    expect(salveazaFactura(facturaTest).judetClient).toBeNull();
    salveazaFactura(facturaTest, null, null, 'AB');
    expect(citesteFacturi()[1].judetClient).toBe('AB');
  });

  it('facturi vechi fără câmpul judetClient se citesc cu null', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].judetClient;
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({ ...emisa, judetClient: null });
  });
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/facturi-stocate.test.ts`
Expected: FAIL — câmpul nu există.

- [ ] **Step 3: Implementează**

În `lib/types.ts`, în `FacturaEmisaSchema`, după `produseLinii`:

```ts
  judetClient: z.string().nullable().default(null),
```

În `lib/server/facturi-stocate.ts`, `salveazaFactura` devine:

```ts
export function salveazaFactura(
  f: FacturaExtrasa,
  proiect: string | null = null,
  produseLinii: (string | null)[] | null = null,
  judetClient: string | null = null,
): FacturaEmisa {
  const facturi = citesteFacturi(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const emisa: FacturaEmisa = {
    ...f,
    id: randomUUID(),
    dataIncasarii: null,
    proiect,
    spv: { stare: 'netrimisa', idIncarcare: null, mesaj: null },
    produseLinii,
    judetClient,
  };
  facturi.push(emisa);
  scrieColectie(caleFisier(), facturi);
  return emisa;
}
```

Compat: în helper-ele `factura()` din `lib/cash-flow.test.ts`, `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts`, adaugă `judetClient: null,` lângă `produseLinii: null,`. Dacă `npx tsc --noEmit` găsește alte literale, corectează-le la fel.

- [ ] **Step 4: Rulează toată suita + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS tot, typecheck curat.

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/server/facturi-stocate.ts lib/server/facturi-stocate.test.ts lib/cash-flow.test.ts lib/proiecte.test.ts lib/pachet-contabil.test.ts
git commit -m "Județul clientului pe factura emisă"
```

---

### Task 2: `<ClientJudet>` în generatorul Saga

**Files:**
- Modify: `lib/export/saga.ts`
- Test: `lib/export/saga.test.ts` (completări)

**Interfaces:**
- Produces: `genereazaSagaXml(facturi: FacturaExtrasa[], conturi?: (string | null)[], judeteClienti?: (string | null)[]): string` — `judeteClienti[j]` = județul clientului facturii j; non-null → `<ClientJudet>` imediat după `<ClientCIF>`; fără parametru → XML neschimbat.

- [ ] **Step 1: Adaugă testele care pică**

În `lib/export/saga.test.ts`:

```ts
  it('cu judeteClienti → ClientJudet după ClientCIF', () => {
    const xml = genereazaSagaXml([FACTURA], undefined, ['AB']);
    const antet = new XMLParser().parse(xml).Facturi.Factura.Antet;
    expect(antet.ClientJudet).toBe('AB');
    expect(xml).toContain('</ClientCIF><ClientJudet>AB</ClientJudet>');
  });

  it('fără judeteClienti → fără element ClientJudet', () => {
    expect(genereazaSagaXml([FACTURA])).not.toContain('<ClientJudet>');
  });
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/export/saga.test.ts`
Expected: FAIL — al treilea argument nu există.

- [ ] **Step 3: Implementează**

În `lib/export/saga.ts`, semnătura devine:

```ts
export function genereazaSagaXml(
  facturi: FacturaExtrasa[],
  conturi?: (string | null)[],
  judeteClienti?: (string | null)[],
): string {
  const blocuri = facturi.map((f, j) => {
```

iar în array-ul `antet`, imediat după `el('ClientCIF', f.client.cui),`:

```ts
      ...(judeteClienti?.[j] ? [el('ClientJudet', judeteClienti[j] as string)] : []),
```

- [ ] **Step 4: Rulează toată suita**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 5: Commit**

```bash
git add lib/export/saga.ts lib/export/saga.test.ts
git commit -m "Generatorul Saga emite ClientJudet când e cunoscut"
```

---

### Task 3: Emiterea + pachetul + UI

**Files:**
- Modify: `app/api/emite/route.ts`
- Modify: `app/api/pachet-contabil/route.ts`
- Modify: `app/page.tsx`
- Test: completări în `app/api/emite/route.test.ts`, `app/api/pachet-contabil/route.test.ts`

**Interfaces:**
- Consumes: `salveazaFactura(f, proiect, produseLinii, judetClient)` (Task 1); `genereazaSagaXml(facturi, conturi?, judeteClienti?)` (Task 2).
- Produces: body-ul emiterii acceptă `judetClient` opțional (validat, uppercase, gol→null); pachetul transmite `[f.judetClient]` la ieșiri; formularul are câmpul cu datalist.

- [ ] **Step 1: Adaugă testele care pică**

`app/api/emite/route.test.ts`, în `describe('POST /api/emite')`:

```ts
  it('judetClient se salvează cu majuscule; absent → null', async () => {
    await POST(cerere({ factura, judetClient: 'ab' }));
    await POST(cerere({ factura: { ...factura, numar: '43' } }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].judetClient).toBe('AB');
    expect(salvate[1].judetClient).toBeNull();
  });

  it.each([['ABC'], ['1A'], ['A B']])('judetClient invalid %s → 400', async (judet) => {
    const raspuns = await POST(cerere({ factura, judetClient: judet }));
    expect(raspuns.status).toBe(400);
  });
```

`app/api/pachet-contabil/route.test.ts`, în `describe('GET /api/pachet-contabil')`:

```ts
  it('factura cu județ → XML-ul de ieșire conține ClientJudet', async () => {
    salveazaFactura(facturaTest, null, null, 'AG');
    const raspuns = await GET(cerere('?luna=2026-06'));
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).toContain('<ClientJudet>AG</ClientJudet>');
  });
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run app/api/emite/route.test.ts app/api/pachet-contabil/route.test.ts`
Expected: FAIL pe cele 3 teste noi.

- [ ] **Step 3: Implementează API-urile**

`app/api/emite/route.ts` — `BodySchema` primește:

```ts
  judetClient: z.string().trim().regex(/^[A-Za-z]{1,2}$/).optional().nullable(),
```

după `const proiect = …;` adaugă:

```ts
  const judetClient = parsat.data.judetClient ? parsat.data.judetClient.toUpperCase() : null;
```

iar apelul de salvare devine:

```ts
    salveazaFactura(f, proiect, produseLinii, judetClient);
```

Notă: schema respinge body-urile cu `judetClient` nevalid cu mesajul generic
existent de 400 („Datele facturii sunt incomplete sau invalide") — suficient.

`app/api/pachet-contabil/route.ts` — bucla de ieșiri devine:

```ts
  for (const f of miscari.emiseInLuna) {
    const conturi = f.produseLinii?.map((id) => (id ? (contProdus.get(id) ?? null) : null));
    zip.file(numeFisierSaga(f), genereazaSagaXml([f], conturi, [f.judetClient]));
  }
```

- [ ] **Step 4: UI — câmpul cu datalist**

În `app/page.tsx`:

1. Constanta județelor, sub `const COTE = [21, 11, 0];`:

```tsx
const JUDETE: [string, string][] = [
  ['AB', 'Alba'], ['AR', 'Arad'], ['AG', 'Argeș'], ['BC', 'Bacău'], ['BH', 'Bihor'],
  ['BN', 'Bistrița-Năsăud'], ['BT', 'Botoșani'], ['BV', 'Brașov'], ['BR', 'Brăila'],
  ['B', 'București'], ['BZ', 'Buzău'], ['CS', 'Caraș-Severin'], ['CL', 'Călărași'],
  ['CJ', 'Cluj'], ['CT', 'Constanța'], ['CV', 'Covasna'], ['DB', 'Dâmbovița'],
  ['DJ', 'Dolj'], ['GL', 'Galați'], ['GR', 'Giurgiu'], ['GJ', 'Gorj'], ['HR', 'Harghita'],
  ['HD', 'Hunedoara'], ['IL', 'Ialomița'], ['IS', 'Iași'], ['IF', 'Ilfov'],
  ['MM', 'Maramureș'], ['MH', 'Mehedinți'], ['MS', 'Mureș'], ['NT', 'Neamț'],
  ['OT', 'Olt'], ['PH', 'Prahova'], ['SM', 'Satu Mare'], ['SJ', 'Sălaj'],
  ['SB', 'Sibiu'], ['SV', 'Suceava'], ['TR', 'Teleorman'], ['TM', 'Timiș'],
  ['TL', 'Tulcea'], ['VS', 'Vaslui'], ['VL', 'Vâlcea'], ['VN', 'Vrancea'],
];
```

2. Stare nouă, lângă `const [proiect, setProiect] = useState('');`:

```tsx
  const [judetClient, setJudetClient] = useState('');
```

3. În fieldset-ul „Client", după label-ul „Adresă":

```tsx
          <label>
            Județ (opțional)
            <input
              list="lista-judete"
              value={judetClient}
              onChange={(e) => setJudetClient(e.target.value.toUpperCase())}
              placeholder="ex: AB"
              maxLength={2}
            />
            <datalist id="lista-judete">
              {JUDETE.map(([cod, nume]) => (
                <option key={cod} value={cod}>
                  {nume}
                </option>
              ))}
            </datalist>
          </label>
```

4. În `descarcaXml`, body-ul primește:

```tsx
        judetClient: judetClient.trim() || null,
```

(lângă `produseLinii`).

- [ ] **Step 5: Rulează toată suita + lint + build**

Run: `npx vitest run && npm run lint && npm run build`
Expected: teste PASS, lint curat, build ok.

- [ ] **Step 6: Verificare manuală**

Run: `npm run dev`:
1. Emitere: câmpul Județ sugerează din datalist (scrii „Cl" → CJ/CL); emite cu AB.
2. Pachet: XML-ul ieșirii conține `<ClientJudet>AB</ClientJudet>`.

Expected: ambele, fără erori în consolă.

- [ ] **Step 7: Commit**

```bash
git add app/api/emite/route.ts app/api/emite/route.test.ts app/api/pachet-contabil/route.ts app/api/pachet-contabil/route.test.ts app/page.tsx
git commit -m "Câmpul de județ al clientului la emitere, transmis în XML-ul Saga"
```
