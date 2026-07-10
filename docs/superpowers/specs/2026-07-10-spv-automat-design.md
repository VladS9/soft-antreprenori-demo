# Design: SPV automat (pas 5 din spec-platforma)

Data: 2026-07-10. Aprobat de utilizator, cu mandat de execuție completă.

## Scop

Trimiterea e-Facturii în SPV cu un click și o bifă verde pe factură, în loc
de descărcat XML + urcat manual în portalul ANAF.

## Context decisiv

Utilizatorul NU are încă certificat digital calificat și nici aplicație
OAuth înregistrată la ANAF. Construim **integrarea pregătită**: cod complet
și testat (cu fixtures + fetch stub-uit), activat prin 3 variabile de env
când apar actele. Până atunci UI-ul arată funcția dezactivată + ghidul de
birocrație.

## Fapte API ANAF (verificate 2026-07-10, surse: ghid Mandato 2026 +
tutorial licomp.ro; de re-verificat la primul apel real pe mediul de test)

- OAuth2: `https://logincert.anaf.ro/anaf-oauth2/v1/authorize` și `/token`;
  parametru special `token_content_type=jwt`; access token ~90 zile,
  refresh token ~365 zile; `grant_type=authorization_code` / `refresh_token`.
- Bază REST: `https://api.anaf.ro/{test|prod}/FCTEL/rest`.
- Upload: `POST {baza}/upload?standard=UBL&cif={cifFaraRO}`, body = XML-ul
  e-Factura, `Content-Type: text/xml`, `Authorization: Bearer {jwt}`.
  Răspuns: `<header ... ExecutionStatus="0" index_incarcare="5006096656"/>`;
  `ExecutionStatus` diferit de 0 = eroare (mesajul în elementele `Errors`).
- Stare: `GET {baza}/stareMesaj?id_incarcare={index}` → `<header ...
  stare="ok|nok|in prelucrare" id_descarcare="..."/>`.
- Limită: ~100 cereri/minut per CIF — irelevant la volumul nostru.

## Model de date (`lib/types.ts`)

`FacturaEmisaSchema` primește:

```ts
spv: z
  .object({
    stare: z.enum(['netrimisa', 'in_curs', 'trimisa', 'eroare']),
    idIncarcare: z.string().nullable(),
    mesaj: z.string().nullable(),
  })
  .default({ stare: 'netrimisa', idIncarcare: null, mesaj: null }),
```

`default` = facturile vechi trec validarea nemodificate (pattern-ul de la
`proiect`). Tip derivat `StareSpv` pentru enum.

## Stocare

- `lib/server/facturi-stocate.ts`: funcție nouă
  `actualizeazaSpv(id: string, spv: FacturaEmisa['spv']): FacturaEmisa` —
  aceeași mecanică precum `marcheazaIncasata` (id inexistent →
  `FacturaInexistenta`).
- Token OAuth în `date/spv-token.json`:
  `{ accessToken, refreshToken, obtinutLa }` — citire/scriere atomică
  (temp+rename) direct în modulul client; `date/` e deja în `.gitignore`,
  tokenul nu ajunge niciodată în git sau în răspunsuri API.

## Client ANAF (`lib/server/anaf-spv.ts`)

Config din env, citit la fiecare apel:
- `ANAF_CLIENT_ID`, `ANAF_CLIENT_SECRET` — de la înregistrarea aplicației
- `ANAF_MEDIU` — `test` sau `prod` (implicit `test`)
- `ANAF_REDIRECT_URI` — implicit `http://localhost:3000/api/spv/callback`

Funcții:
- `esteConfigurat(): boolean` — ambele credențiale prezente
- `urlAutorizare(): string` — authorize cu `response_type=code`,
  `client_id`, `redirect_uri`, `token_content_type=jwt`
- `schimbaCodPeToken(cod: string): Promise<void>` — POST token
  (form-urlencoded), salvează `spv-token.json`
- `reimprospateazaToken(): Promise<void>` — `grant_type=refresh_token`
- `trimiteFactura(xml: string, cif: string): Promise<string>` — upload,
  întoarce `index_incarcare`; CIF-ul se trimite FĂRĂ prefixul RO
  (strip `RO`/`ro` din `furnizor.cui`); `ExecutionStatus` ≠ 0 → aruncă
  `EroareAnaf` cu mesajul din răspuns
- `stareFactura(idIncarcare: string): Promise<{ stare: string; idDescarcare: string | null }>`
- toate apelurile: la răspuns 401, un singur retry după refresh; token
  lipsă → `EroareAnaf('Neautorizat — conectează-te la SPV')`
- parsarea XML-urilor de răspuns cu `fast-xml-parser` (există)
- `class EroareAnaf extends Error {}`

Fără dependențe noi — `fetch` e global în Node/Next.

## API-uri

- `GET /api/spv/config` → 200 `{ configurat: boolean, autorizat: boolean, mediu: string }`
  (autorizat = există token salvat). Pentru UI.
- `GET /api/spv/autorizeaza` → 503 `{ eroare }` dacă neconfigurat; altfel
  redirect 307 la `urlAutorizare()`.
- `GET /api/spv/callback?code=…` → schimbă codul pe token, redirect la
  `/cash-flow?spv=conectat`; fără `code` sau eșec → redirect la
  `/cash-flow?spv=eroare`.
- `POST /api/spv/trimite` body `{ id }` (Zod) → citește factura (404 dacă
  nu există), generează XML-ul cu `genereazaEFacturaXml` existent, upload;
  succes → salvează `spv: { stare: 'in_curs', idIncarcare, mesaj: null }`,
  200 `{ factura }`; `EroareAnaf` → salvează `stare: 'eroare', mesaj`,
  502 `{ eroare }`; neconfigurat → 503.
- `GET /api/spv/stare?id={idFactura}` → cere `stareMesaj`, mapează:
  `ok → trimisa`, `nok → eroare` (mesaj: „Respinsă de ANAF — vezi detaliile
  în SPV"), `in prelucrare → in_curs`; salvează pe factură, 200 `{ factura }`.
  Factură fără `idIncarcare` → 400.

## UI

- **Cash-flow** (acolo e lista cu id-uri): coloană nouă „SPV":
  - `netrimisa` → buton „Trimite în SPV" (dezactivat cu title explicativ +
    link la ghid dacă `configurat=false`)
  - `in_curs` → „⏳ În prelucrare" + buton „Verifică"
  - `trimisa` → „✓ Trimisă" (verde — bifa promisă)
  - `eroare` → „✗ Eroare" (roșu) cu `title={mesaj}` + buton „Reîncearcă"
  - starea `configurat/autorizat` vine din `GET /api/spv/config`; dacă e
    configurat dar neautorizat → link „Conectează-te la SPV" (spre
    `/api/spv/autorizeaza`); parametrul `?spv=conectat|eroare` din URL
    afișează confirmarea
- **Emitere**: sub butoanele de export, o notă statică: „După emitere,
  trimite factura în SPV din pagina de cash-flow." Ajustare față de
  designul inițial (buton direct pe emitere): `/api/emite` nu întoarce
  id-ul facturii salvate, iar cash-flow are deja lista + refresh — butonul
  per factură acolo e drumul scurt corect.

## Ghid birocrație (`docs/ghid-spv.md`, linkat din UI)

Pașii concreți: 1) cumpără certificat calificat (certSIGN/DigiSign/
AlfaSign/Trans Sped, ~40–60 €/an); 2) înrolare în SPV ca reprezentant al
firmei; 3) în SPV → înregistrează aplicația OAuth (primești client_id +
client_secret; redirect URI = `http://localhost:3000/api/spv/callback`);
4) completează `.env.local` cu cele 3 variabile; 5) `ANAF_MEDIU=test`,
conectare, o factură de probă, verifică bifa; 6) abia apoi `prod`.

## Erori

- neconfigurat → 503 cu mesaj care trimite la ghid
- ANAF indisponibil / non-2xx → `EroareAnaf` cu status + fragment din corp;
  starea facturii devine `eroare` doar la trimitere (nu la verificare —
  verificarea eșuată lasă starea neschimbată și întoarce 502)
- tokenul nu se loghează și nu apare în niciun răspuns API

## Testare (TDD; fără apeluri reale la ANAF)

- `anaf-spv.test.ts`: `esteConfigurat`, `urlAutorizare` (parametri exacți),
  parsare răspuns upload din fixture (index_incarcare; ExecutionStatus≠0 →
  EroareAnaf cu mesaj), parsare stareMesaj (ok/nok/in prelucrare), strip
  RO din CIF, retry pe 401 după refresh — totul cu `vi.stubGlobal('fetch', …)`
  și fixtures XML din documentația ANAF
- `facturi-stocate.test.ts`: `actualizeazaSpv` (persistă; id inexistent);
  facturi vechi fără câmpul `spv` → default `netrimisa`
- teste route: config (configurat/nu), trimite (200 + stare salvată,
  502 + eroare salvată, 404, 503), stare (mapările, 400 fără idIncarcare),
  callback (redirecturi) — cu env setat/curățat per test și fetch stub-uit
- **verificarea reală pe mediul de test ANAF e blocată pe certificat** —
  primul lucru de făcut când apare (ghid pas 5)

## Explicit amânat (YAGNI)

Trimitere automată la emitere (întâi manual — vezi erorile), descărcarea
facturilor primite din SPV (listaMesaje/descarcare), descărcarea dovezii
semnate (id_descarcare — îl stocăm implicit prin idIncarcare, atât),
conturi multiple de utilizator, criptarea tokenului pe disc (fișier local,
single-user; se revizitează dacă aplicația se găzduiește).
