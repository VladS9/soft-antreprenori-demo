# Design: facturile primite în pachetul contabil

Data: 2026-07-10. Aprobat de utilizator, cu mandat de execuție completă.

## Scop

Cheltuielile importate din XML e-Factura își păstrează fișierul original,
iar pachetul lunar pentru contabil include și facturile de intrare, în
formatul de import Saga — contabilul primește tot: ieșiri, intrări,
registru.

## Decizii

1. **XML-ul original (UBL) se stochează pe disc** la salvarea cheltuielii:
   `date/facturi-primite/<idCheltuiala>.xml`, scriere atomică (temp+rename,
   pattern existent). `Cheltuiala` primește `areXml: boolean` cu Zod
   `.default(false)` — înregistrările vechi trec validarea nemodificate.
2. **Validare la graniță**: `POST /api/cheltuieli` acceptă câmp nou
   opțional `xml: string`; serverul îl re-parsează cu `parseazaEFactura`
   (există) înainte de orice scriere — XML care nu e factură validă → 400,
   nu se stochează nimic.
3. **Conversia pentru contabil se face la generarea pachetului**, nu la
   import: UBL-ul lunii se parsează → `FacturaExtrasa` → `genereazaSagaXml`
   (există) → fișier `F_<cifFurnizor>_<nr>_<data>.xml` în ZIP. Direcția e
   automată: `FurnizorCIF` ≠ CIF-ul firmei → Saga importă în **Intrări**
   (comportament verificat pe instalarea reală la ieșiri).
4. **UBL-ul original NU intră în ZIP** — contabilul importă doar formatul
   Saga; originalul rămâne arhivat pe disc.
5. **Cheltuielile manuale** (fără XML) rămân doar în registrul de casă —
   nu au datele unei facturi complete.

## Model (`lib/types.ts`)

`CheltuialaSchema` primește:

```ts
areXml: z.boolean().default(false),
```

## Stocarea fișierelor (`lib/server/facturi-primite.ts`, nou)

Env `DOSAR_FACTURI_PRIMITE` ?? `'date/facturi-primite'`, citit per apel.

- `salveazaXmlPrimit(idCheltuiala: string, xml: string): void` — mkdir
  recursiv + scriere atomică în `<dosar>/<idCheltuiala>.xml`
- `citesteXmlPrimit(idCheltuiala: string): string | null` — null dacă
  fișierul lipsește
- `stergeXmlPrimit(idCheltuiala: string): void` — idempotent (rm force)

## API

- **`POST /api/cheltuieli`** (modificat): body acceptă `xml: z.string()
  .optional()`. Dacă e prezent: `parseazaEFactura(xml)` într-un try/catch —
  eșec → 400 `{ eroare: 'XML-ul nu a putut fi citit ca e-Factura…' }`,
  nimic scris. Succes → `salveazaCheltuiala({ …, areXml: true })`, apoi
  `salveazaXmlPrimit(id, xml)`. Dacă scrierea fișierului eșuează după
  salvarea cheltuielii → cheltuiala se șterge înapoi (`stergeCheltuiala`)
  și răspunde 500 (fără cheltuială-fantomă cu areXml true și fișier lipsă).
- **`DELETE /api/cheltuieli`** (modificat): după `stergeCheltuiala`,
  `stergeXmlPrimit(id)` (idempotent, nu aruncă pe fișier lipsă).
- **`GET /api/pachet-contabil`** (modificat): pentru fiecare cheltuială a
  lunii cu `areXml`: citește UBL-ul, parsează, generează XML Saga per
  factură primită, adaugă în ZIP ca `F_<cifFurnizorFaraRO>_<nr>_<data>.xml`
  (numărul sanitizat ca la ieșiri). Fișier lipsă sau parsare eșuată →
  factura respectivă e sărită (cheltuiala rămâne în registru), pachetul se
  generează. Condiția de 404 „nicio mișcare" rămâne neschimbată.
  Coliziune de nume cu ieșirile: numele conțin CIF-ul furnizorului extern —
  diferit de al firmei — deci nu se ciocnesc.

## UI (`app/proiecte/page.tsx`)

- stare nouă `xmlPrimit: string | null`; `preCompleteazaDinXml` păstrează
  textul XML în state pe lângă pre-completarea câmpurilor
- `adaugaCheltuiala` trimite și `xml: xmlPrimit ?? undefined`; după succes
  golește `xmlPrimit`
- schimbarea manuală a rândului deschis (alt proiect) golește `xmlPrimit`
  (pattern-ul existent de resetare a formularului)
- indicator mic în formular când există XML atașat („XML e-Factura atașat")

## Erori

Regulile existente: 400 la XML invalid înainte de orice scriere; 500 cu
rollback la eșecul scrierii fișierului; pachetul nu se blochează pe un
fișier corupt (factura respectivă e omisă din intrări, rămâne în registru).

## Testare (TDD, vitest existent)

- `facturi-primite.test.ts`: round-trip salvare/citire, lipsă → null,
  ștergere idempotentă
- `cheltuieli/route.test.ts`: POST cu XML valid → cheltuială cu
  `areXml: true` + fișier pe disc; XML invalid → 400, nimic scris;
  DELETE șterge și fișierul; POST fără xml → comportament neschimbat,
  `areXml: false`
- `pachet-contabil/route.test.ts`: cheltuială cu XML (UBL generat cu
  `genereazaEFacturaXml` — round-trip real) → ZIP conține și
  `F_<cifFurnizor>_…`.xml cu conținut Saga; fișier lipsă → pachet fără
  intrarea respectivă, fără eroare
- datele vechi fără `areXml` se citesc cu `false` (test de compat)

## Explicit amânat (YAGNI)

Descărcarea individuală a UBL-urilor originale, includerea lor în ZIP,
dedup pe numărul facturii furnizorului, descărcarea automată din SPV
(vine odată cu certificatul — listaMesaje/descarcare).
