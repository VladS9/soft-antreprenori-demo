# Design: pachetul lunar pentru contabil (pas 4 din spec-platforma)

Data: 2026-07-10. Aprobat de utilizator în sesiunea de brainstorming, cu
mandat de execuție completă (fără opriri de aprobare).

## Scop

La final de lună, antreprenorul apasă un buton și primește o arhivă pe care
contabilul o importă în Saga Desktop (Diverse → Import date), fără să
culeagă manual nimic.

## Decizii luate (cu utilizatorul)

1. **Conținut v1: Saga XML ieșiri + registru de casă.** Facturile primite
   ca XML NU intră încă — la importul unei cheltuieli salvăm doar
   suma/furnizor/data, nu fișierul. Pas viitor: păstrarea XML-ului original
   la „Din XML e-Factura" și includerea lui în arhivă.
2. **Livrare: un singur fișier ZIP**, generat cu jszip 3.10.1 — deja pe
   disc ca dependență a exceljs; se declară direct în `package.json`
   (zero download nou). Verificat funcțional înainte de design.
3. **UI: secțiune pe `/cash-flow`** — `<input type="month">` nativ,
   implicit luna trecută (aia se predă contabilului), buton „Descarcă
   pachetul pentru contabil (Saga)".

## Filtrare pe lună (`lib/pachet-contabil.ts`, funcții pure)

```ts
interface RandRegistru {
  data: string;              // YYYY-MM-DD
  tip: 'incasare' | 'plata';
  document: string;          // ex: „Factura FM-42" / descrierea cheltuielii
  partener: string;          // client / furnizor („—" dacă lipsește)
  suma: number;
}

miscariLuna(facturi: FacturaEmisa[], cheltuieli: Cheltuiala[], luna: string): {
  emiseInLuna: FacturaEmisa[];      // dataEmitere începe cu luna
  randuriRegistru: RandRegistru[];  // încasări (dataIncasarii în lună, suma = total cu TVA)
                                    // + plăți (cheltuieli cu data în lună, suma = suma cheltuielii)
                                    // sortate cronologic după data, la egalitate încasările întâi
  totalIncasari: number;
  totalPlati: number;
}
```

- luna e `'YYYY-MM'`; apartenența = `data.startsWith(luna)` (string ISO)
- încasarea intră în luna `dataIncasarii`, chiar dacă factura e emisă în
  altă lună; suma încasării = `total` (cu TVA — atâția bani au intrat)
- plățile din cheltuieli folosesc `suma` (fără TVA — limitare cunoscută:
  nu stocăm TVA-ul cheltuielii; notat în Excel în antet)
- rotunjiri: `Math.round(n * 100) / 100`
- **fără sold inițial** — nu îl cunoaștem (nu există Open Banking);
  coloana de sold nu apare, contabilul reconciliază

## Excel registru (`lib/export/registru-excel.ts`)

```ts
genereazaRegistruExcel(randuri: RandRegistru[], totalIncasari: number,
                       totalPlati: number, luna: string): Promise<Buffer>
```

exceljs (există). O foaie „Registru": titlu cu luna, notă „plățile din
cheltuieli sunt fără TVA", antet Data | Tip | Document | Partener |
Încasare | Plată, câte un rând pe mișcare (suma în coloana tipului),
rând final de totaluri. Datele în format `zz.ll.aaaa` (ca în Saga).

## API (`app/api/pachet-contabil/route.ts`)

`GET /api/pachet-contabil?luna=YYYY-MM`

- `luna` validată cu Zod (`z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)`);
  lipsă/invalidă → 400 `{ eroare }`
- citește facturile + cheltuielile (fișier corupt → 500 `{ eroare }`,
  pattern existent)
- nicio factură emisă ȘI niciun rând de registru în lună → 404
  `{ eroare: 'Nicio mișcare în luna …' }` (nu trimitem arhivă goală)
- altfel ZIP (jszip, `generateAsync({ type: 'nodebuffer' })`) cu:
  - `facturi-emise-saga-YYYY-MM.xml` — `genereazaSagaXml(emiseInLuna)`
    (generatorul existent din lib/export/saga.ts; `FacturaEmisa` e
    structural compatibil cu `FacturaExtrasa`); doar dacă există emise
  - `registru-casa-YYYY-MM.xlsx` — doar dacă există rânduri de registru
- răspuns 200: `Content-Type: application/zip`,
  `Content-Disposition: attachment; filename="pachet-contabil-YYYY-MM.zip"`

`jszip` se adaugă în `dependencies` din `package.json` la versiunea deja
instalată (`^3.10.1`) — singura schimbare de dependențe, fără download.

## UI (`app/cash-flow/page.tsx`)

Secțiune nouă sub cifre (înaintea graficului): titlu „Pachetul pentru
contabil", `<input type="month">` cu valoarea implicită luna calendaristică
precedentă, buton care face `fetch('/api/pachet-contabil?luna=…')` →
la succes descarcă blob-ul (pattern-ul `descarcaXml` din emitere);
la eroare afișează `{ eroare }` în avertismentul existent al paginii.
Stiluri: clase existente + minim necesar la finalul `globals.css`.

## Erori

Aceleași reguli: fișier corupt → 500 cu mesaj; lună goală → 404 cu mesaj
clar afișat în UI; lună invalidă → 400.

## Testare (TDD — vitest existent)

- `pachet-contabil.test.ts`: filtrare pe granițe de lună (31/01 vs 01/02),
  încasare în altă lună decât emiterea, sortare cronologică, totaluri,
  lună goală
- `registru-excel.test.ts`: round-trip — buffer-ul citit înapoi cu exceljs
  are rândurile și totalurile corecte
- `route.test.ts`: 400 lună lipsă/invalidă; 404 lună goală; 200 → zip
  citit cu `JSZip.loadAsync` conține exact fișierele așteptate, XML-ul
  conține numărul facturii; 500 fișier corupt
- UI: verificare manuală end-to-end

## Avertisment moștenit

Formatul XML Saga din `lib/export/saga.ts` e marcat „neverificat într-o
instalare Saga reală" — pachetul îl folosește ca atare; validarea cu un
contabil / instalare Saga rămâne o sarcină de produs, în afara acestui pas.

## Explicit amânat (YAGNI)

Facturile primite ca XML în arhivă (cere salvarea fișierelor la import),
registru de bancă separat de cel de casă, sold inițial/final, semnare sau
parolare arhivă, trimitere automată pe e-mail către contabil.
