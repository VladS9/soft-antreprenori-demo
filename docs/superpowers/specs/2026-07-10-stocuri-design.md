# Design: stocuri simple (pas 6 din spec-platforma)

Data: 2026-07-10. Aprobat de utilizator, cu mandat de execuție completă.

## Scop

Catalog de produse cu stoc în timp real, istoric de intrări/ieșiri și
scădere automată din stoc la emiterea facturilor. Vizual, nu contabil —
fără conturi 371, fără fișe de magazie.

## Decizii luate (cu utilizatorul)

1. **Scope v1 = nucleul**: catalog + mișcări + legătura cu facturile.
   Poze, scanare barcode și notificări push — pași următori (roșul din
   tabel e „notificarea" v1).
2. **Stocul e derivat, nu stocat**: stoc curent = suma intrărilor −
   suma ieșirilor, calculat din istoricul de mișcări. O singură sursă de
   adevăr, zero drift între câmp și istoric.
3. **Stoc negativ permis, dar evidențiat** (galben) — realitatea din
   depozit bate evidența; corecția se face cu o intrare manuală.
4. **Modelul partajat `FacturaExtrasa`/`LinieFactura` NU se modifică**
   (e copiat din proiectul-frate „Automatizare facturi"). Legătura
   linie→produs circulă doar prin body-ul cererii de emitere.

## Model de date (`lib/types.ts`, stocare prin `lib/server/stocare.ts`)

```ts
export const ProdusSchema = z.object({
  id: z.string(),                      // UUID la salvare
  nume: z.string(),
  cod: z.string().nullable(),          // cod intern sau EAN, opțional
  pretUnitar: z.number(),
  cotaTVA: z.number(),
  pragAlerta: z.number().nullable(),   // sub prag → roșu în tabel
});

export const MiscareStocSchema = z.object({
  id: z.string(),
  produsId: z.string(),
  tip: z.enum(['intrare', 'iesire']),
  cantitate: z.number(),               // > 0 (validat la API)
  data: z.string(),                    // YYYY-MM-DD
  motiv: z.string(),                   // „Recepție marfă", „Factura FM-42", text liber
});
```

Fișiere: `date/produse.json`, `date/miscari-stoc.json` (`date/` e deja
în .gitignore).

## Stocare (`lib/server/produse-stocate.ts`, `lib/server/miscari-stocate.ts`)

Pattern-ul existent (`cheltuieli-stocate.ts`), peste `citesteColectie`/
`scrieColectie`; env-uri `CALE_PRODUSE`, `CALE_MISCARI` citite per apel.

- produse: `citesteProduse()`, `salveazaProdus(p: Omit<Produs,'id'>)`,
  `stergeProdus(id)` → `ProdusInexistent` pe id necunoscut
- mișcări: `citesteMiscari()`, `salveazaMiscare(m: Omit<MiscareStoc,'id'>)`

## Agregare (`lib/stocuri.ts`, funcții pure)

- `stocuriCurente(miscari: MiscareStoc[]): Map<string, number>` —
  intrări − ieșiri per produsId; cantitățile rotunjite la 2 zecimale
  (produse vândute la kg există)
- `stareStoc(produs: Produs, stoc: number): 'ok' | 'sub_prag' | 'negativ'`
  — negativ < 0; sub_prag când `pragAlerta !== null && stoc <= pragAlerta`;
  negativ are prioritate

## Legătura cu facturile

- Body-ul `POST /api/emite` primește opțional
  `produseLinii: z.array(z.string().nullable()).optional()` — element i =
  id-ul produsului pentru linia i (null = linie fără produs). Lungime
  diferită de numărul liniilor → 400.
- După salvarea facturii, pentru fiecare linie cu produs se creează o
  mișcare `iesire` cu `cantitate = linia.cantitate`,
  `data = factura.dataEmitere`, `motiv = "Factura {serie-}numar"`.
  ProdusId inexistent → 400 înainte de a salva orice (validare întâi).
- Ordinea: factura se salvează întâi (evidența fiscală primează); dacă
  scrierea mișcărilor eșuează după aceea, răspunsul e tot XML 200 dar
  discrepanța se corectează manual din /stocuri — caz de fișier corupt
  între două scrieri, extrem de rar; NU blocăm emiterea pe stocuri.
  Validarea produseleor se face însă ÎNAINTE de orice scriere.
- UI emitere: `<datalist id="lista-produse">` pe câmpul de descriere al
  fiecărei linii, populat din `GET /api/produse` la încărcare; la
  potrivire exactă de nume: pre-completează `pretUnitar` + `cotaTVA` și
  reține `produsId` pentru linia respectivă; body-ul trimite
  `produseLinii`.

## API

- `GET /api/produse` → 200 `{ produse }`; 500 corupt.
- `POST /api/produse` body `{ nume: nevid (trim), cod: string|null,
  pretUnitar: number >= 0, cotaTVA: number >= 0, pragAlerta: number|null }`
  → 201 `{ produs }`; 400.
- `DELETE /api/produse` body `{ id }` → 200; 404 inexistent; 409 dacă
  produsul are mișcări (istoricul nu se orfaniză); 400 body invalid.
- `GET /api/miscari-stoc` → 200 `{ miscari }`.
- `POST /api/miscari-stoc` body `{ produsId, tip: 'intrare'|'iesire',
  cantitate: number > 0, data: z.iso.date(), motiv: nevid (trim) }` →
  201 `{ miscare }`; 400; 404 produsId inexistent.

## Pagina `/stocuri` (client component, stil registru contabil)

- tabel: Produs | Cod | Preț | Stoc | Prag — rând cu `celula-rosu` pe
  stoc la `sub_prag`, clasă galbenă la `negativ`
- formular „Adaugă produs" (nume, cod opțional, preț, cotă TVA din COTE
  existente, prag opțional)
- expand per produs (pattern-ul buton + `aria-expanded` din /proiecte):
  istoricul mișcărilor (dată, tip, cantitate, motiv, cronologic
  descrescător) + formular mișcare manuală (tip, cantitate, dată implicit
  azi, motiv implicit „Recepție marfă" la intrare / „Corecție" la ieșire)
  + buton șterge produs (doar fără mișcări; altfel title explică)
- stare goală: explică primul pas (adaugi produs, apoi emiterea scade
  singură stocul)
- linkuri: emitere ↔ cash-flow ↔ proiecte ↔ stocuri (paragraful
  `descriere` al fiecărei pagini)

## Erori

Regulile existente: fișier corupt → 500 cu mesaj, UI îl afișează;
validare Zod la toate graniţele; 404/409 semantice.

## Testare (TDD, vitest existent)

- stocare produse + mișcări: round-trip, ștergere, id inexistent
- `lib/stocuri.ts`: stocuri din mișcări mixte, produs fără mișcări
  (absent din Map → tratat 0), negativ, sub prag, prioritatea negativ,
  rotunjire
- API produse: CRUD + 409 cu mișcări; API mișcări: validări, 404
- `/api/emite`: cu `produseLinii` → mișcări de ieșire create cu motiv
  corect; lungime greșită → 400 fără nicio scriere; produs inexistent →
  400 fără nicio scriere; fără `produseLinii` → comportament neschimbat
- UI: verificare manuală end-to-end

## Explicit amânat (YAGNI)

Poze de produs, scanare barcode, notificări (e-mail/push), editarea
produsului (fără mișcări: ștergi și re-adaugi; cu mișcări: vine când
doare), rezervări, loturi, FIFO/LIFO, prețuri de achiziție pe intrări,
unități de măsură.
