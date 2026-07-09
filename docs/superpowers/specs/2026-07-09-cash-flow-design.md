# Design: cash-flow simplu (pas 2 din spec-platforma)

Data: 2026-07-09. Aprobat de utilizator în sesiunea de brainstorming.

## Scop

Antreprenorul vede dintr-o privire: cât a emis, cât a încasat, cât are de
încasat. Pentru asta, facturile emise trebuie salvate (azi nu se salvează
nicăieri — XML-ul doar se descarcă) și trebuie să poată fi marcate ca
încasate.

## Decizii luate (cu utilizatorul)

1. **Stocare: fișier JSON pe server** (`date/facturi.json`). Nu localStorage
   (risc pierdere date la ștergerea istoricului), nu SQLite (dependență nouă,
   prematură la zeci–sute de facturi; migrăm dacă devine lent).
2. **Plată: încasată integral, cu dată.** Un buton, o dată. Plăți parțiale —
   când le cere cineva.
3. **Dashboard: cifre + listă + grafic pe luni.** Fără previziune 30 de zile
   în v1 (cere date de cheltuieli, inexistente încă), fără librărie de
   grafice (bare CSS).
4. **Salvarea se face în `POST /api/emite`**, înainte de a returna XML-ul —
   un singur punct, imposibil de emis fără salvare. Dashboard pe pagină nouă
   `/cash-flow`; `page.tsx` (emiterea) rămâne curată.

## Model de date (`lib/types.ts`)

```ts
FacturaEmisaSchema = FacturaExtrasaSchema.extend({
  id: z.string(),              // UUID generat la salvare
  dataIncasarii: z.string().nullable(), // null = neîncasată
});
```

Tipul `FacturaEmisa` derivat din schemă, ca restul fișierului.

## Stocare (`lib/server/facturi-stocate.ts`)

Fișier `date/facturi.json` — array de `FacturaEmisa`. Directorul `date/` e
în `.gitignore` (date reale ale utilizatorului).

Funcții:
- `citesteFacturi(): FacturaEmisa[]` — fișier lipsă → `[]` (prima rulare);
  fișier corupt (JSON invalid sau schema nu trece) → aruncă eroare explicită.
- `salveazaFactura(f: FacturaExtrasa): FacturaEmisa` — generează `id`
  (crypto.randomUUID), `dataIncasarii: null`, adaugă în array.
- `marcheazaIncasata(id: string, data: string | null): FacturaEmisa` —
  setează/anulează încasarea (null = anulare); id inexistent → eroare.

Scrierea e atomică: scrie într-un fișier temporar, apoi `rename` peste cel
vechi. Un fișier corupt nu se suprascrie niciodată — protecție împotriva
pierderii de date.

## API

- `POST /api/emite` (existent, modificat): după validare, salvează factura
  prin `salveazaFactura`, apoi returnează XML-ul. Dacă salvarea eșuează,
  răspunde 500 și NU returnează XML (altfel factura ar exista la client dar
  nu în evidență).
- `GET /api/facturi` (nou): `{ facturi: FacturaEmisa[] }`.
- `PATCH /api/facturi` (nou): body `{ id, dataIncasarii }` (validat cu Zod);
  404 pentru id inexistent, 400 pentru body invalid.

## Agregare (`lib/cash-flow.ts`, funcții pure)

- totaluri: emis, încasat, de încasat (sume `total` după `dataIncasarii`)
- grupare pe luni (după `dataEmitere`): emis vs încasat per lună
- scadență depășită: `dataScadenta` în trecut și neîncasată

Funcții pure peste `FacturaEmisa[]` — testabile fără fișiere sau API.

## UI (`app/cash-flow/page.tsx` + CSS module)

Stil „registru contabil" din `app/globals.css`. Conținut:
- 3 cifre mari: total emis / încasat / de încasat
- grafic bare pe luni (emis vs încasat), bare CSS pur
- lista facturilor: număr, client, data emiterii, total, status; rând cu
  scadență depășită evidențiat roșu
- buton „Marchează încasată" (data implicită: azi) și anulare pentru
  greșeli; apelează `PATCH /api/facturi`, reîncarcă lista
- link către `/cash-flow` din pagina de emitere (și înapoi)

## Erori

- fișier corupt: `GET /api/facturi` → 500 cu mesaj clar; UI afișează eroarea,
  nu listă goală (listă goală ar minți)
- emitere cu salvare eșuată: 500, fără XML (vezi API)

## Testare (TDD — test roșu întâi, vitest existent)

- `facturi-stocate.test.ts`: round-trip salvare/citire, marcare + anulare,
  fișier lipsă → `[]`, fișier corupt → eroare, id inexistent → eroare
- `cash-flow.test.ts`: totaluri, grupare pe luni, scadențe depășite,
  listă goală
- `route.test.ts` (emite, existent): emiterea salvează factura; salvare
  eșuată → 500 fără XML
- API facturi: GET + PATCH (validare body, 404)

## Explicit amânat (YAGNI)

Plăți parțiale, filtre/căutare, paginare, previziune 30 zile, Open Banking,
diagramă cheltuieli, conturi de utilizator. Se adaugă când există nevoie
reală.

Decizie de revizitat: graficul pe luni atribuie încasarea lunii *emiterii*
(cum cere spec-ul de mai sus). Un cash-flow strict ar atribui-o lunii
*încasării* (`dataIncasarii`). De decis la următoarea iterație pe grafice.
