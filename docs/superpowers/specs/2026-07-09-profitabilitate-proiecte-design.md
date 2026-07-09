# Design: profitabilitate pe proiect (pas 3 din spec-platforma)

Data: 2026-07-09. Aprobat de utilizator în sesiunea de brainstorming.
Diferențiatorul față de SmartBill/Oblio/FGO (vezi docs/spec-platforma.md).

## Scop

Antreprenorul pune facturile emise și cheltuielile pe proiecte și vede per
proiect: venituri, cheltuieli, profit, marjă — live, fără contabil.

## Decizii luate (cu utilizatorul)

1. **Cheltuieli: manual + import XML e-Factura.** Cheltuiala se adaugă de
   mână (sumă + descriere) sau dintr-un XML e-Factura descărcat din SPV —
   parserul `parseazaEFactura` există deja în `lib/import/efactura.ts` și
   pre-completează furnizor/sumă/dată. Manualul acoperă bonuri și chitanțe.
2. **Proiectul e un nume liber cu autocomplete.** Fără entitate separată,
   fără CRUD de proiecte: proiectul „există" când prima factură sau
   cheltuială îl folosește. Autocomplete nativ (`<datalist>`) din numele
   deja folosite. Redenumire/arhivare — mai târziu.
3. **UI: o singură pagină `/proiecte` cu detaliu expandabil.** Tabel cu
   agregatele; click pe rând → facturile, cheltuielile și formularul de
   adăugare, sub rând. Fără rute dinamice.
4. **Banii pe proiect sunt fără TVA.** Venit = `totalFaraTVA` al facturii
   emise; cheltuiala manuală se introduce ca sumă fără TVA (eticheta
   câmpului o spune explicit); din XML se ia `totalFaraTVA`. TVA-ul nu e
   nici venit, nici cost — cu TVA marja ar ieși falsă.

## Model de date (`lib/types.ts`)

```ts
// FacturaEmisaSchema primește câmp nou:
proiect: z.string().nullable().default(null),
```

`default(null)` face ca înregistrările vechi din `date/facturi.json`
(fără câmpul `proiect`) să treacă validarea la citire, completate cu
`null`. Zero migrare de date.

```ts
export const CheltuialaSchema = z.object({
  id: z.string(),                    // UUID generat la salvare
  proiect: z.string(),               // obligatoriu — cheltuiala există doar pe proiect
  descriere: z.string(),
  furnizor: z.string().nullable(),   // completat de parser la import XML
  suma: z.number(),                  // fără TVA, > 0 (validat la API)
  data: z.string(),                  // dată ISO YYYY-MM-DD
});
export type Cheltuiala = z.infer<typeof CheltuialaSchema>;
```

Fișier nou: `date/cheltuieli.json` (array de `Cheltuiala`), în `date/`
deja ignorat de git.

## Stocare (refactor + modul nou)

A doua entitate stocată cere extragerea logicii comune — altfel copiem
~50 de linii. Comportamentul rămâne identic; testele existente pentru
`facturi-stocate` rămân verzi neschimbate.

- **`lib/server/stocare.ts` (nou, generic):**
  - `citesteColectie<T>(cale: string, schema: ZodType<T[]>): T[]` —
    fișier lipsă → `[]`; JSON invalid sau schema picată → eroare explicită
    care numește calea și NU suprascrie.
  - `scrieColectie<T>(cale: string, elemente: T[]): void` — mkdir + scriere
    atomică (temp + rename).
- **`lib/server/facturi-stocate.ts`** — devine subțire peste `stocare.ts`;
  păstrează exact API-ul public actual (`citesteFacturi`, `salveazaFactura`,
  `marcheazaIncasata`, `FacturaInexistenta`, env `CALE_FACTURI`).
  `salveazaFactura(f, proiect)` primește al doilea parametru
  (`string | null`) și îl pune pe factură.
- **`lib/server/cheltuieli-stocate.ts` (nou):** env `CALE_CHELTUIELI` ??
  `'date/cheltuieli.json'`, citită la fiecare apel; funcții:
  - `citesteCheltuieli(): Cheltuiala[]`
  - `salveazaCheltuiala(c: Omit<Cheltuiala, 'id'>): Cheltuiala`
  - `stergeCheltuiala(id: string): void` — id inexistent → `CheltuialaInexistenta`

## API

- **`POST /api/emite`** (modificat): body `{ factura, proiect? }` —
  `proiect: z.string().nullable().optional()`; string gol se normalizează
  la `null`. Se transmite la `salveazaFactura`.
- **`GET /api/cheltuieli`** (nou): 200 `{ cheltuieli: Cheltuiala[] }`;
  500 `{ eroare }` pe fișier corupt.
- **`POST /api/cheltuieli`** (nou): body Zod
  `{ proiect: string nevid, descriere: string nevid, furnizor: string|null,
  suma: number > 0, data: dată ISO }` → 201 `{ cheltuiala }`; 400 invalid;
  500 fișier corupt.
- **`DELETE /api/cheltuieli`** (nou): body `{ id }` → 200; 404 id
  inexistent; 400 body invalid. Greșelile există.
- **`POST /api/cheltuieli/parseaza`** (nou): body = XML brut
  (`Content-Type: application/xml` sau text). Rulează `parseazaEFactura`,
  întoarce 200 `{ furnizor: string, suma: number (totalFaraTVA),
  data: string (dataEmitere), descriere: string (numele furnizorului +
  seria/numărul facturii) }`. **Nu salvează nimic** — doar pre-completează
  formularul; utilizatorul confirmă/editează și trimite POST-ul normal.
  XML neparsabil sau care nu e factură → 400 cu mesaj.
- **`GET /api/proiecte`** (nou): 200 `{ proiecte: string[] }` — numele
  distincte din facturi + cheltuieli, sortate alfabetic; sursă pentru
  autocomplete.

## Agregare (`lib/proiecte.ts`, funcții pure)

```ts
peProiecte(facturi: FacturaEmisa[], cheltuieli: Cheltuiala[]):
  { proiect: string; venituri: number; cheltuieli: number;
    profit: number; marja: number | null }[]
```

- venituri = suma `totalFaraTVA` a facturilor cu acel `proiect`
- cheltuieli = suma `suma` a cheltuielilor proiectului
- profit = venituri − cheltuieli; marja = profit/venituri (procent,
  rotunjit la 1 zecimală), `null` când veniturile sunt 0 (nu împărțim la 0)
- rotunjire bani: `Math.round(n * 100) / 100` (pattern existent)
- facturile cu `proiect: null` NU apar aici (rămân în cash-flow)
- sortare: alfabetic după proiect
- un proiect care are doar cheltuieli (fără facturi) apare cu venituri 0

## UI

- **Formularul de emitere (`app/page.tsx`):** câmp nou „Proiect (opțional)"
  lângă serie/număr — `<input list="lista-proiecte">` + `<datalist>` populat
  din `GET /api/proiecte` la încărcarea paginii. Valoarea pleacă în body-ul
  `POST /api/emite`. Zero librării.
- **Pagină nouă `/proiecte` (`app/proiecte/page.tsx`, client component):**
  - tabel: Proiect | Venituri | Cheltuieli | Profit | Marjă % — profit
    negativ cu clasa existentă `celula-rosu`
  - click pe rând → expand sub rând (pattern-ul vizual `expand`/`rand-linii`
    există în globals.css): facturile emise ale proiectului (număr, dată,
    total fără TVA), cheltuielile (descriere, furnizor, dată, sumă, buton
    șterge), formular „Adaugă cheltuială": descriere, sumă fără TVA, dată
    (implicit azi), furnizor opțional + buton „Din XML e-Factura" care
    deschide un file input, trimite conținutul la `/api/cheltuieli/parseaza`
    și pre-completează câmpurile
  - datele: `GET /api/facturi` + `GET /api/cheltuieli` la încărcare,
    agregare cu `peProiecte` pe client (pattern-ul din `/cash-flow`)
  - stare goală: mesaj care explică cum apar proiectele (pui un nume de
    proiect pe o factură la emitere)
  - eroare de citire → mesajul erorii, nu listă goală
- **Linkuri:** emitere ↔ cash-flow ↔ proiecte (în paragraful `descriere`
  al fiecărei pagini).

## Erori

Aceleași reguli ca la cash-flow: fișier corupt → 500 cu mesaj clar, UI
afișează eroarea; validare Zod la toate trust boundary-urile API (sumă
strict pozitivă, dată ISO reală — `z.iso.date()`, nume proiect nevid).

## Testare (TDD — test roșu întâi, vitest existent)

- `stocare.test.ts`: generic — round-trip, fișier lipsă, JSON corupt
  (nu suprascrie), schemă picată
- `facturi-stocate.test.ts` (existent): rămâne verde; test nou —
  `salveazaFactura(f, 'X')` pune proiectul; facturi vechi fără câmp
  `proiect` se citesc cu `proiect: null`
- `cheltuieli-stocate.test.ts`: round-trip, ștergere, id inexistent
- `proiecte.test.ts`: agregare pe mai multe proiecte, profit negativ,
  marjă null la venituri 0, facturi fără proiect excluse, doar-cheltuieli
- API: emite cu/fără proiect; cheltuieli GET/POST/DELETE (validări, 404);
  parseaza — XML valid (rotund cu XML-ul generat de `genereazaEFacturaXml`),
  XML invalid → 400; proiecte — distinct + sortat
- UI: verificare manuală end-to-end (fără librării de test DOM în proiect)

## Explicit amânat (YAGNI)

Task-uri pe proiect, redenumire/arhivare proiect, status, atașamente
(poze bonuri), cheltuieli recurente, alocarea unei facturi pe mai multe
proiecte, editarea cheltuielilor (ștergi și adaugi din nou).
