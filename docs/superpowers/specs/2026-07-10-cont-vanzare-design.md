# Design: cont de vânzare pe produs (facturi gata contate în Saga)

Data: 2026-07-10. Aprobat de utilizator, cu mandat de execuție completă.

## Scop

Facturile emise cu produse legate pe linii intră în Saga cu `<Cont>`
completat (ex. 704 servicii, 707 mărfuri) — contabilul nu mai completează
nimic la validare. S-a văzut nevoia exact la testul pe instalarea reală:
„Validez" cere cont pe fiecare linie.

## Decizii

1. **`Produs.contVanzare: string | null`**, Zod `.default(null)` —
   produsele vechi trec validarea. Opțional în formularul de produs, cu
   hint: „704 servicii / 707 mărfuri — îl confirmă contabilul".
2. **`FacturaEmisa.produseLinii: (string|null)[] | null`**, Zod
   `.default(null)` — legătura linie→produs (azi folosită doar la scăderea
   stocului și aruncată) se salvează pe factura emisă. Modelul partajat
   `FacturaExtrasa`/`LinieFactura` rămâne neatins.
3. **`genereazaSagaXml(facturi, conturi?)`** — al doilea parametru
   opțional `conturi?: (string | null)[]`, conturile per linie pentru
   cazul folosit de pachet (o factură per apel). Linia cu cont non-null →
   element `<Cont>` după `<TVA>`. Apelurile existente rămân valide
   (parametru opțional — fără divergență de proiectul-frate; schimbarea
   e additivă și merită portată și acolo la următoarea sincronizare).
4. **Pachetul contabil**: la generarea ieșirilor, pentru facturile cu
   `produseLinii` face lookup în catalogul de produse și construiește
   `conturi[i] = produs.contVanzare ?? null`; linii fără produs sau produs
   fără cont → null (fără `<Cont>`, ca azi). Produs șters între timp →
   null (lookup ratat = fără cont, nu eroare).
5. **Intrările** (facturile primite) NU primesc cont — cheltuielile n-au
   produse legate; contabilul contează intrările ca până acum.

## Modificări

- `lib/types.ts`: `contVanzare` în `ProdusSchema`; `produseLinii` în
  `FacturaEmisaSchema`.
- `lib/server/facturi-stocate.ts`: `salveazaFactura(f, proiect?, produseLinii?)`
  — al treilea parametru opțional `(string|null)[] | null = null`, salvat
  pe factură.
- `app/api/emite/route.ts`: transmite `produseLinii` (deja validat) și la
  `salveazaFactura`, nu doar la mișcările de stoc.
- `app/api/produse/route.ts`: `PostSchema` acceptă
  `contVanzare: z.string().trim().min(1).nullable()` (opțional cu
  `.optional()` → normalizat la null); răspunsul conține câmpul.
- `lib/export/saga.ts`: parametrul `conturi`; test nou pentru `<Cont>`.
- `app/api/pachet-contabil/route.ts`: lookup produse la ieșiri.
- `app/stocuri/page.tsx`: câmp „Cont vânzare (opțional)" în formularul de
  produs + coloană mică în tabel (sau afișare în expand — cel mai simplu:
  coloană „Cont" după „Prag").

## Erori

Nimic nou: validare Zod la graniță; lookup-uri ratate degradează la
comportamentul de azi (fără `<Cont>`).

## Testare (TDD)

- types/stocare: produs cu/fără `contVanzare` (compat vechi); factură cu
  `produseLinii` salvată și citită (compat vechi → null)
- `saga.test.ts`: `conturi` → `<Cont>` doar pe liniile cu valoare;
  fără parametru → XML identic cu azi
- API produse: POST cu/fără `contVanzare`
- emite: `produseLinii` ajunge pe factura salvată
- pachet: factură cu produs cu cont → XML-ul din ZIP conține `<Cont>704</Cont>`;
  produs fără cont → fără element; produs șters → fără element
- UI: verificare manuală

## Explicit amânat (YAGNI)

Editarea contului pe produs existent (ștergi/re-adaugi dacă n-are mișcări;
altfel vine odată cu editarea produsului), cont pe cheltuieli/intrări,
nomenclator de conturi validat.
