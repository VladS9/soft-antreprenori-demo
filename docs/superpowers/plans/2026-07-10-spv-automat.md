# SPV automat — Plan de implementare

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trimiterea e-Facturii în SPV cu un click din cash-flow, cu bifă verde pe factură — integrare completă, activată prin env când utilizatorul obține certificatul + aplicația OAuth ANAF.

**Architecture:** Câmp `spv` pe `FacturaEmisa` (default compat cu datele vechi). Client ANAF în `lib/server/anaf-spv.ts` (OAuth cu `token_content_type=jwt`, upload, stareMesaj; token în `date/spv-token.json`; config din env, citită per apel). Cinci route handlers sub `app/api/spv/*`. Coloană SPV pe cash-flow. Toate testele stub-uiesc `fetch` global (vitest `vi.stubGlobal`) — zero apeluri reale la ANAF.

**Tech Stack:** Next.js 16.2.10, Zod 4, fast-xml-parser (există), fetch global Node. Zero dependențe noi.

## Global Constraints

- TDD obligatoriu: test roșu întâi. Cod, identificatori, mesaje commit, texte UI în **română**.
- Spec: `docs/superpowers/specs/2026-07-10-spv-automat-design.md` — conține faptele API ANAF verificate (URL-uri, parametri, formatele XML de răspuns).
- Rulare teste: `npx vitest run`. Nicio dependență nouă.
- URL-uri ANAF exacte: authorize/token pe `https://logincert.anaf.ro/anaf-oauth2/v1/…` cu `token_content_type=jwt`; REST pe `https://api.anaf.ro/{test|prod}/FCTEL/rest`; upload `POST …/upload?standard=UBL&cif={cifFaraRO}` cu `Content-Type: text/xml`; stare `GET …/stareMesaj?id_incarcare=…`.
- Env: `ANAF_CLIENT_ID`, `ANAF_CLIENT_SECRET`, `ANAF_MEDIU` (`test` implicit / `prod`), `ANAF_REDIRECT_URI` (implicit `http://localhost:3000/api/spv/callback`); pentru teste `CALE_TOKEN_SPV` (implicit `date/spv-token.json`) — toate citite la fiecare apel, nu la import.
- Tokenul OAuth nu apare niciodată în loguri, răspunsuri API sau git.
- Fișier corupt → 500; neconfigurat → 503 cu mesaj care trimite la `docs/ghid-spv.md`.
- `date/` e în `.gitignore` — nu commitezi nimic din el.

---

### Task 1: Câmpul `spv` pe factură + `actualizeazaSpv`

**Files:**
- Modify: `lib/types.ts`
- Modify: `lib/server/facturi-stocate.ts`
- Modify: `lib/cash-flow.test.ts`, `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts` (helper-ele `factura()` primesc câmpul nou — altfel pică typecheck-ul)
- Test: `lib/server/facturi-stocate.test.ts` (completări)

**Interfaces:**
- Consumes: `scrieColectie` din `lib/server/stocare.ts`, `FacturaInexistenta` (există).
- Produces:
  - `SpvSchema` (Zod) și `type Spv = { stare: 'netrimisa' | 'in_curs' | 'trimisa' | 'eroare'; idIncarcare: string | null; mesaj: string | null }` în `lib/types.ts`
  - `FacturaEmisa.spv: Spv` cu default `{ stare: 'netrimisa', idIncarcare: null, mesaj: null }` (înregistrările vechi trec validarea)
  - `actualizeazaSpv(id: string, spv: Spv): FacturaEmisa` în `facturi-stocate.ts`

- [ ] **Step 1: Adaugă testele care pică**

În `lib/server/facturi-stocate.test.ts`, importă și `actualizeazaSpv` din `./facturi-stocate`, apoi adaugă la final:

```ts
describe('actualizeazaSpv', () => {
  it('factura nouă are spv netrimisă implicit', () => {
    const emisa = salveazaFactura(facturaTest);
    expect(emisa.spv).toEqual({ stare: 'netrimisa', idIncarcare: null, mesaj: null });
  });

  it('setează starea SPV și persistă', () => {
    const emisa = salveazaFactura(facturaTest);
    actualizeazaSpv(emisa.id, { stare: 'in_curs', idIncarcare: '5006096656', mesaj: null });
    expect(citesteFacturi()[0].spv).toEqual({
      stare: 'in_curs',
      idIncarcare: '5006096656',
      mesaj: null,
    });
  });

  it('id inexistent → FacturaInexistenta', () => {
    expect(() =>
      actualizeazaSpv('nu-exista', { stare: 'trimisa', idIncarcare: '1', mesaj: null }),
    ).toThrow(FacturaInexistenta);
  });

  it('facturi vechi fără câmpul spv se citesc cu spv netrimisă', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].spv;
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({
      ...emisa,
      spv: { stare: 'netrimisa', idIncarcare: null, mesaj: null },
    });
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/facturi-stocate.test.ts`
Expected: FAIL — `actualizeazaSpv` nu există.

- [ ] **Step 3: Implementează**

În `lib/types.ts`, înainte de `FacturaEmisaSchema`:

```ts
export const SpvSchema = z.object({
  stare: z.enum(['netrimisa', 'in_curs', 'trimisa', 'eroare']),
  idIncarcare: z.string().nullable(),
  mesaj: z.string().nullable(),
});
```

În `FacturaEmisaSchema`, după `proiect`:

```ts
  spv: SpvSchema.default({ stare: 'netrimisa', idIncarcare: null, mesaj: null }),
```

Lângă tipurile derivate:

```ts
export type Spv = z.infer<typeof SpvSchema>;
```

În `lib/server/facturi-stocate.ts`: importă `type Spv` din `../types`, în `salveazaFactura` obiectul `emisa` primește și `spv: { stare: 'netrimisa', idIncarcare: null, mesaj: null }` (după `proiect`), iar la final:

```ts
export function actualizeazaSpv(id: string, spv: Spv): FacturaEmisa {
  const facturi = citesteFacturi();
  const factura = facturi.find((f) => f.id === id);
  if (!factura) throw new FacturaInexistenta(`Nu există factură cu id-ul ${id}`);
  factura.spv = spv;
  scrieColectie(caleFisier(), facturi);
  return factura;
}
```

În fiecare din `lib/cash-flow.test.ts`, `lib/proiecte.test.ts`, `lib/pachet-contabil.test.ts`, în helper-ul `factura()`, adaugă lângă `proiect: null`:

```ts
    spv: { stare: 'netrimisa' as const, idIncarcare: null, mesaj: null },
```

- [ ] **Step 4: Rulează toată suita + typecheck — trebuie să treacă**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS tot, typecheck curat.

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/server/facturi-stocate.ts lib/server/facturi-stocate.test.ts lib/cash-flow.test.ts lib/proiecte.test.ts lib/pachet-contabil.test.ts
git commit -m "Starea SPV pe facturile emise, cu compatibilitate pentru datele vechi"
```

---

### Task 2: Clientul ANAF (OAuth + upload + stare)

**Files:**
- Create: `lib/server/anaf-spv.ts`
- Test: `lib/server/anaf-spv.test.ts`

**Interfaces:**
- Consumes: `fast-xml-parser` (există), fetch global, node:fs.
- Produces (Task 3 le folosește exact așa):
  - `class EroareAnaf extends Error {}`
  - `esteConfigurat(): boolean`, `esteAutorizat(): boolean`
  - `urlAutorizare(): string`
  - `schimbaCodPeToken(cod: string): Promise<void>`
  - `trimiteFactura(xml: string, cui: string): Promise<string>` — întoarce `index_incarcare`
  - `stareFactura(idIncarcare: string): Promise<{ stare: string; idDescarcare: string | null }>`

- [ ] **Step 1: Scrie testele care pică**

```ts
// lib/server/anaf-spv.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  EroareAnaf,
  esteAutorizat,
  esteConfigurat,
  schimbaCodPeToken,
  stareFactura,
  trimiteFactura,
  urlAutorizare,
} from './anaf-spv';

const RASPUNS_UPLOAD_OK =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" dateResponse="202607101200" ExecutionStatus="0" index_incarcare="5006096656"/>';

const RASPUNS_UPLOAD_EROARE =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" dateResponse="202607101200" ExecutionStatus="1">' +
  '<Errors errorMessage="CIF-ul din factura nu corespunde"/></header>';

const RASPUNS_STARE_OK =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="ok" id_descarcare="3008662942"/>';

const RASPUNS_STARE_PRELUCRARE =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="in prelucrare"/>';

function raspuns(body: string, status = 200, contentType = 'application/xml'): Response {
  return new Response(body, { status, headers: { 'Content-Type': contentType } });
}

let dosar: string;
let caleToken: string;

function scrieTokenValid() {
  writeFileSync(
    caleToken,
    JSON.stringify({ accessToken: 'jwt-acces', refreshToken: 'jwt-refresh', obtinutLa: '2026-07-10T00:00:00.000Z' }),
    'utf-8',
  );
}

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'anaf-spv-test-'));
  caleToken = join(dosar, 'spv-token.json');
  process.env.CALE_TOKEN_SPV = caleToken;
  process.env.ANAF_CLIENT_ID = 'client-test';
  process.env.ANAF_CLIENT_SECRET = 'secret-test';
  process.env.ANAF_MEDIU = 'test';
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_TOKEN_SPV;
  delete process.env.ANAF_CLIENT_ID;
  delete process.env.ANAF_CLIENT_SECRET;
  delete process.env.ANAF_MEDIU;
  vi.unstubAllGlobals();
});

describe('esteConfigurat / esteAutorizat', () => {
  it('configurat doar cu ambele credențiale', () => {
    expect(esteConfigurat()).toBe(true);
    delete process.env.ANAF_CLIENT_SECRET;
    expect(esteConfigurat()).toBe(false);
  });

  it('autorizat doar dacă există tokenul salvat', () => {
    expect(esteAutorizat()).toBe(false);
    scrieTokenValid();
    expect(esteAutorizat()).toBe(true);
  });
});

describe('urlAutorizare', () => {
  it('conține parametrii OAuth exacți', () => {
    const url = new URL(urlAutorizare());
    expect(url.origin + url.pathname).toBe('https://logincert.anaf.ro/anaf-oauth2/v1/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('client-test');
    expect(url.searchParams.get('token_content_type')).toBe('jwt');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/api/spv/callback');
  });
});

describe('schimbaCodPeToken', () => {
  it('trimite codul și salvează tokenul pe disc', async () => {
    const fetchFals = vi.fn(async () =>
      raspuns(JSON.stringify({ access_token: 'jwt-nou', refresh_token: 'refresh-nou' }), 200, 'application/json'),
    );
    vi.stubGlobal('fetch', fetchFals);

    await schimbaCodPeToken('cod-123');

    const [url, init] = fetchFals.mock.calls[0];
    expect(url).toBe('https://logincert.anaf.ro/anaf-oauth2/v1/token');
    const body = String(init.body);
    expect(body).toContain('grant_type=authorization_code');
    expect(body).toContain('code=cod-123');
    expect(body).toContain('client_id=client-test');
    expect(body).toContain('token_content_type=jwt');

    const salvat = JSON.parse(readFileSync(caleToken, 'utf-8'));
    expect(salvat.accessToken).toBe('jwt-nou');
    expect(salvat.refreshToken).toBe('refresh-nou');
  });

  it('răspuns non-2xx → EroareAnaf', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => raspuns('nu', 400)));
    await expect(schimbaCodPeToken('cod-rau')).rejects.toThrow(EroareAnaf);
  });
});

describe('trimiteFactura', () => {
  it('face upload cu CIF fără prefixul RO și întoarce index_incarcare', async () => {
    scrieTokenValid();
    const fetchFals = vi.fn(async () => raspuns(RASPUNS_UPLOAD_OK));
    vi.stubGlobal('fetch', fetchFals);

    const index = await trimiteFactura('<Invoice/>', 'RO14399840');

    expect(index).toBe('5006096656');
    const [url, init] = fetchFals.mock.calls[0];
    expect(url).toBe('https://api.anaf.ro/test/FCTEL/rest/upload?standard=UBL&cif=14399840');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('text/xml');
    expect(init.headers.Authorization).toBe('Bearer jwt-acces');
    expect(init.body).toBe('<Invoice/>');
  });

  it('ExecutionStatus diferit de 0 → EroareAnaf cu mesajul ANAF', async () => {
    scrieTokenValid();
    vi.stubGlobal('fetch', vi.fn(async () => raspuns(RASPUNS_UPLOAD_EROARE)));
    await expect(trimiteFactura('<Invoice/>', 'RO14399840')).rejects.toThrow(/CIF-ul din factura/);
  });

  it('fără token salvat → EroareAnaf de neautorizare, fără apel la ANAF', async () => {
    const fetchFals = vi.fn();
    vi.stubGlobal('fetch', fetchFals);
    await expect(trimiteFactura('<Invoice/>', 'RO14399840')).rejects.toThrow(/Neautorizat/);
    expect(fetchFals).not.toHaveBeenCalled();
  });

  it('401 → reîmprospătează tokenul și reîncearcă o dată', async () => {
    scrieTokenValid();
    const fetchFals = vi
      .fn()
      .mockResolvedValueOnce(raspuns('expirat', 401))
      .mockResolvedValueOnce(
        raspuns(JSON.stringify({ access_token: 'jwt-proaspat', refresh_token: 'refresh-2' }), 200, 'application/json'),
      )
      .mockResolvedValueOnce(raspuns(RASPUNS_UPLOAD_OK));
    vi.stubGlobal('fetch', fetchFals);

    const index = await trimiteFactura('<Invoice/>', 'RO14399840');

    expect(index).toBe('5006096656');
    expect(fetchFals).toHaveBeenCalledTimes(3);
    const [urlToken, initToken] = fetchFals.mock.calls[1];
    expect(urlToken).toBe('https://logincert.anaf.ro/anaf-oauth2/v1/token');
    expect(String(initToken.body)).toContain('grant_type=refresh_token');
    const [, initRetry] = fetchFals.mock.calls[2];
    expect(initRetry.headers.Authorization).toBe('Bearer jwt-proaspat');
  });
});

describe('stareFactura', () => {
  it('parsează starea ok cu id_descarcare', async () => {
    scrieTokenValid();
    const fetchFals = vi.fn(async () => raspuns(RASPUNS_STARE_OK));
    vi.stubGlobal('fetch', fetchFals);

    const rezultat = await stareFactura('5006096656');

    expect(rezultat).toEqual({ stare: 'ok', idDescarcare: '3008662942' });
    expect(fetchFals.mock.calls[0][0]).toBe(
      'https://api.anaf.ro/test/FCTEL/rest/stareMesaj?id_incarcare=5006096656',
    );
  });

  it('parsează „in prelucrare" fără id_descarcare', async () => {
    scrieTokenValid();
    vi.stubGlobal('fetch', vi.fn(async () => raspuns(RASPUNS_STARE_PRELUCRARE)));
    expect(await stareFactura('5006096656')).toEqual({ stare: 'in prelucrare', idDescarcare: null });
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run lib/server/anaf-spv.test.ts`
Expected: FAIL — modulul `./anaf-spv` nu există.

- [ ] **Step 3: Implementează**

```ts
// lib/server/anaf-spv.ts
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { XMLParser } from 'fast-xml-parser';

export class EroareAnaf extends Error {}

interface TokenSpv {
  accessToken: string;
  refreshToken: string;
  obtinutLa: string;
}

const URL_AUTHORIZE = 'https://logincert.anaf.ro/anaf-oauth2/v1/authorize';
const URL_TOKEN = 'https://logincert.anaf.ro/anaf-oauth2/v1/token';

function config() {
  return {
    clientId: process.env.ANAF_CLIENT_ID ?? '',
    clientSecret: process.env.ANAF_CLIENT_SECRET ?? '',
    mediu: process.env.ANAF_MEDIU === 'prod' ? 'prod' : 'test',
    redirectUri: process.env.ANAF_REDIRECT_URI ?? 'http://localhost:3000/api/spv/callback',
  };
}

function bazaRest(): string {
  return `https://api.anaf.ro/${config().mediu}/FCTEL/rest`;
}

function caleToken(): string {
  return process.env.CALE_TOKEN_SPV ?? 'date/spv-token.json';
}

export function esteConfigurat(): boolean {
  const c = config();
  return Boolean(c.clientId && c.clientSecret);
}

export function esteAutorizat(): boolean {
  return existsSync(caleToken());
}

function citesteToken(): TokenSpv {
  const cale = caleToken();
  if (!existsSync(cale)) {
    throw new EroareAnaf('Neautorizat — conectează-te la SPV din pagina de cash-flow.');
  }
  return JSON.parse(readFileSync(cale, 'utf-8'));
}

function scrieToken(token: TokenSpv): void {
  const cale = caleToken();
  mkdirSync(dirname(cale), { recursive: true });
  const temp = `${cale}.tmp`;
  writeFileSync(temp, JSON.stringify(token, null, 2), 'utf-8');
  renameSync(temp, cale);
}

export function urlAutorizare(): string {
  const c = config();
  const parametri = new URLSearchParams({
    response_type: 'code',
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    token_content_type: 'jwt',
  });
  return `${URL_AUTHORIZE}?${parametri}`;
}

async function cereToken(parametri: URLSearchParams): Promise<void> {
  const c = config();
  parametri.set('client_id', c.clientId);
  parametri.set('client_secret', c.clientSecret);
  parametri.set('token_content_type', 'jwt');
  const r = await fetch(URL_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: parametri.toString(),
  });
  if (!r.ok) throw new EroareAnaf(`ANAF a răspuns ${r.status} la cererea de token`);
  const date = await r.json();
  scrieToken({
    accessToken: date.access_token,
    refreshToken: date.refresh_token,
    obtinutLa: new Date().toISOString(),
  });
}

export async function schimbaCodPeToken(cod: string): Promise<void> {
  await cereToken(
    new URLSearchParams({
      grant_type: 'authorization_code',
      code: cod,
      redirect_uri: config().redirectUri,
    }),
  );
}

async function reimprospateazaToken(): Promise<void> {
  const token = citesteToken();
  await cereToken(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token.refreshToken }));
}

// La 401 reîmprospătăm tokenul și reîncercăm o singură dată.
async function cereAutentificata(url: string, initial: RequestInit): Promise<Response> {
  const trimite = () =>
    fetch(url, {
      ...initial,
      headers: { ...(initial.headers as Record<string, string>), Authorization: `Bearer ${citesteToken().accessToken}` },
    });
  let r = await trimite();
  if (r.status === 401) {
    await reimprospateazaToken();
    r = await trimite();
  }
  return r;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });

export async function trimiteFactura(xml: string, cui: string): Promise<string> {
  const cif = cui.trim().replace(/^ro/i, '');
  const r = await cereAutentificata(`${bazaRest()}/upload?standard=UBL&cif=${cif}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml' },
    body: xml,
  });
  if (!r.ok) throw new EroareAnaf(`ANAF a răspuns ${r.status} la trimitere`);
  const antet = parser.parse(await r.text()).header ?? {};
  if (String(antet.ExecutionStatus) !== '0' || !antet.index_incarcare) {
    throw new EroareAnaf(`ANAF a respins trimiterea: ${JSON.stringify(antet.Errors ?? antet)}`);
  }
  return String(antet.index_incarcare);
}

export async function stareFactura(
  idIncarcare: string,
): Promise<{ stare: string; idDescarcare: string | null }> {
  const r = await cereAutentificata(`${bazaRest()}/stareMesaj?id_incarcare=${idIncarcare}`, {
    method: 'GET',
  });
  if (!r.ok) throw new EroareAnaf(`ANAF a răspuns ${r.status} la verificarea stării`);
  const antet = parser.parse(await r.text()).header ?? {};
  if (!antet.stare) throw new EroareAnaf(`Răspuns neașteptat de la ANAF: ${JSON.stringify(antet)}`);
  return {
    stare: String(antet.stare),
    idDescarcare: antet.id_descarcare ? String(antet.id_descarcare) : null,
  };
}
```

- [ ] **Step 4: Rulează testele — trebuie să treacă**

Run: `npx vitest run lib/server/anaf-spv.test.ts`
Expected: PASS, toate cele 11 teste.

- [ ] **Step 5: Rulează toată suita**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 6: Commit**

```bash
git add lib/server/anaf-spv.ts lib/server/anaf-spv.test.ts
git commit -m "Client ANAF pentru SPV: OAuth, upload e-Factura, verificare stare"
```

---

### Task 3: API-urile /api/spv/*

**Files:**
- Create: `app/api/spv/config/route.ts`
- Create: `app/api/spv/autorizeaza/route.ts`
- Create: `app/api/spv/callback/route.ts`
- Create: `app/api/spv/trimite/route.ts`
- Create: `app/api/spv/stare/route.ts`
- Test: `app/api/spv/spv.test.ts` (un singur fișier pentru toate cele 5 handler-e — sunt mici)

**Interfaces:**
- Consumes: tot ce produce Task 2; `actualizeazaSpv`, `citesteFacturi`, `salveazaFactura` + env `CALE_FACTURI` (Task 1 / existente); `genereazaEFacturaXml` din `lib/export/efactura-xml` (există); `type Spv` din `lib/types`.
- Produces:
  - `GET /api/spv/config` → 200 `{ configurat, autorizat, mediu }`
  - `GET /api/spv/autorizeaza` → 307 spre ANAF sau 503 `{ eroare }`
  - `GET /api/spv/callback?code=…` → 307 spre `/cash-flow?spv=conectat|eroare`
  - `POST /api/spv/trimite` `{ id }` → 200 `{ factura }` (stare `in_curs` salvată) / 400 / 404 / 502 (stare `eroare` salvată) / 503
  - `GET /api/spv/stare?id=…` → 200 `{ factura }` (ok→`trimisa`, nok→`eroare`, in prelucrare→`in_curs`) / 400 / 404 / 502

- [ ] **Step 1: Scrie testele care pică**

```ts
// app/api/spv/spv.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../../../lib/types';
import { citesteFacturi, salveazaFactura } from '../../../lib/server/facturi-stocate';
import { GET as configGET } from './config/route';
import { GET as autorizeazaGET } from './autorizeaza/route';
import { GET as callbackGET } from './callback/route';
import { POST as trimitePOST } from './trimite/route';
import { GET as stareGET } from './stare/route';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '42',
  dataEmitere: '2026-07-05',
  dataScadenta: null,
  linii: [
    { descriere: 'Servicii', cantitate: 1, pretUnitar: 100, cotaTVA: 21, valoare: 100, tva: 21 },
  ],
  totaluriPerCota: [{ cota: 21, baza: 100, tva: 21 }],
  totalFaraTVA: 100,
  totalTVA: 21,
  total: 121,
  moneda: 'RON',
  incredereScazuta: [],
};

const RASPUNS_UPLOAD_OK =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" ExecutionStatus="0" index_incarcare="5006096656"/>';

const RASPUNS_STARE_OK =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="ok" id_descarcare="3008662942"/>';

function raspunsXml(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/xml' } });
}

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-spv-test-'));
  process.env.CALE_FACTURI = join(dosar, 'facturi.json');
  process.env.CALE_TOKEN_SPV = join(dosar, 'spv-token.json');
  process.env.ANAF_CLIENT_ID = 'client-test';
  process.env.ANAF_CLIENT_SECRET = 'secret-test';
  process.env.ANAF_MEDIU = 'test';
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
  delete process.env.CALE_TOKEN_SPV;
  delete process.env.ANAF_CLIENT_ID;
  delete process.env.ANAF_CLIENT_SECRET;
  delete process.env.ANAF_MEDIU;
  vi.unstubAllGlobals();
});

function autorizeaza() {
  writeFileSync(
    process.env.CALE_TOKEN_SPV as string,
    JSON.stringify({ accessToken: 'jwt', refreshToken: 'r', obtinutLa: '2026-07-10T00:00:00.000Z' }),
    'utf-8',
  );
}

function cerereJson(url: string, body: unknown): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('GET /api/spv/config', () => {
  it('raportează configurat + autorizat + mediu', async () => {
    autorizeaza();
    expect(await (await configGET()).json()).toEqual({
      configurat: true,
      autorizat: true,
      mediu: 'test',
    });
  });

  it('fără credențiale → configurat false', async () => {
    delete process.env.ANAF_CLIENT_ID;
    const body = await (await configGET()).json();
    expect(body.configurat).toBe(false);
  });
});

describe('GET /api/spv/autorizeaza', () => {
  it('redirecționează spre ANAF cu parametrii OAuth', async () => {
    const raspuns = await autorizeazaGET();
    expect(raspuns.status).toBe(307);
    expect(raspuns.headers.get('Location')).toContain('logincert.anaf.ro/anaf-oauth2/v1/authorize');
  });

  it('neconfigurat → 503 cu trimitere la ghid', async () => {
    delete process.env.ANAF_CLIENT_ID;
    const raspuns = await autorizeazaGET();
    expect(raspuns.status).toBe(503);
    expect((await raspuns.json()).eroare).toContain('ghid');
  });
});

describe('GET /api/spv/callback', () => {
  it('cod valid → salvează tokenul și redirecționează cu spv=conectat', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const raspuns = await callbackGET(new Request('http://localhost:3000/api/spv/callback?code=cod-123'));
    expect(raspuns.status).toBe(307);
    expect(raspuns.headers.get('Location')).toContain('/cash-flow?spv=conectat');
  });

  it('fără cod → redirecționează cu spv=eroare', async () => {
    const raspuns = await callbackGET(new Request('http://localhost:3000/api/spv/callback'));
    expect(raspuns.headers.get('Location')).toContain('/cash-flow?spv=eroare');
  });
});

describe('POST /api/spv/trimite', () => {
  it('trimite XML-ul la ANAF și salvează starea in_curs cu idIncarcare', async () => {
    autorizeaza();
    const emisa = salveazaFactura(facturaTest);
    const fetchFals = vi.fn(async () => raspunsXml(RASPUNS_UPLOAD_OK));
    vi.stubGlobal('fetch', fetchFals);

    const raspuns = await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: emisa.id }));

    expect(raspuns.status).toBe(200);
    expect((await raspuns.json()).factura.spv).toEqual({
      stare: 'in_curs',
      idIncarcare: '5006096656',
      mesaj: null,
    });
    expect(citesteFacturi()[0].spv.stare).toBe('in_curs');
    const [url, init] = fetchFals.mock.calls[0];
    expect(url).toContain('/upload?standard=UBL&cif=14399840');
    expect(String(init.body)).toContain('CIUS-RO');
  });

  it('ANAF respinge → 502 și starea eroare persistată cu mesaj', async () => {
    autorizeaza();
    const emisa = salveazaFactura(facturaTest);
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml('indisponibil', 500)));

    const raspuns = await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: emisa.id }));

    expect(raspuns.status).toBe(502);
    const salvata = citesteFacturi()[0];
    expect(salvata.spv.stare).toBe('eroare');
    expect(salvata.spv.mesaj).toBeTruthy();
  });

  it('neconfigurat → 503', async () => {
    delete process.env.ANAF_CLIENT_ID;
    const raspuns = await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: 'x' }));
    expect(raspuns.status).toBe(503);
  });

  it('factură inexistentă → 404; body invalid → 400', async () => {
    expect((await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: 'nu-exista' }))).status).toBe(404);
    expect((await trimitePOST(cerereJson('http://test/api/spv/trimite', { gresit: 1 }))).status).toBe(400);
  });
});

describe('GET /api/spv/stare', () => {
  it('ok → starea trimisa salvată pe factură', async () => {
    autorizeaza();
    const emisa = salveazaFactura(facturaTest);
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml(RASPUNS_UPLOAD_OK)));
    await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: emisa.id }));
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml(RASPUNS_STARE_OK)));

    const raspuns = await stareGET(new Request(`http://test/api/spv/stare?id=${emisa.id}`));

    expect(raspuns.status).toBe(200);
    expect((await raspuns.json()).factura.spv.stare).toBe('trimisa');
    expect(citesteFacturi()[0].spv.stare).toBe('trimisa');
  });

  it('factură netrimisă (fără idIncarcare) → 400', async () => {
    const emisa = salveazaFactura(facturaTest);
    expect((await stareGET(new Request(`http://test/api/spv/stare?id=${emisa.id}`))).status).toBe(400);
  });

  it('fără id → 400; id inexistent → 404', async () => {
    expect((await stareGET(new Request('http://test/api/spv/stare'))).status).toBe(400);
    expect((await stareGET(new Request('http://test/api/spv/stare?id=nu-exista'))).status).toBe(404);
  });
});
```

- [ ] **Step 2: Rulează testele — trebuie să pice**

Run: `npx vitest run app/api/spv/spv.test.ts`
Expected: FAIL — modulele route nu există.

- [ ] **Step 3: Implementează cele 5 handler-e**

```ts
// app/api/spv/config/route.ts
import { NextResponse } from 'next/server';
import { esteAutorizat, esteConfigurat } from '../../../../lib/server/anaf-spv';

export async function GET(): Promise<Response> {
  return NextResponse.json({
    configurat: esteConfigurat(),
    autorizat: esteAutorizat(),
    mediu: process.env.ANAF_MEDIU === 'prod' ? 'prod' : 'test',
  });
}
```

```ts
// app/api/spv/autorizeaza/route.ts
import { NextResponse } from 'next/server';
import { esteConfigurat, urlAutorizare } from '../../../../lib/server/anaf-spv';

export async function GET(): Promise<Response> {
  if (!esteConfigurat()) {
    return NextResponse.json(
      { eroare: 'SPV neconfigurat: lipsesc ANAF_CLIENT_ID / ANAF_CLIENT_SECRET. Vezi docs/ghid-spv.md.' },
      { status: 503 },
    );
  }
  return NextResponse.redirect(urlAutorizare(), 307);
}
```

```ts
// app/api/spv/callback/route.ts
import { NextResponse } from 'next/server';
import { schimbaCodPeToken } from '../../../../lib/server/anaf-spv';

export async function GET(cerere: Request): Promise<Response> {
  const url = new URL(cerere.url);
  const acasa = new URL('/cash-flow', url.origin);
  const cod = url.searchParams.get('code');
  if (!cod) {
    acasa.searchParams.set('spv', 'eroare');
    return NextResponse.redirect(acasa, 307);
  }
  try {
    await schimbaCodPeToken(cod);
    acasa.searchParams.set('spv', 'conectat');
  } catch {
    acasa.searchParams.set('spv', 'eroare');
  }
  return NextResponse.redirect(acasa, 307);
}
```

```ts
// app/api/spv/trimite/route.ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { actualizeazaSpv, citesteFacturi } from '../../../../lib/server/facturi-stocate';
import { genereazaEFacturaXml } from '../../../../lib/export/efactura-xml';
import { EroareAnaf, esteConfigurat, trimiteFactura } from '../../../../lib/server/anaf-spv';

const BodySchema = z.object({ id: z.string() });

export async function POST(cerere: Request): Promise<Response> {
  if (!esteConfigurat()) {
    return NextResponse.json(
      { eroare: 'SPV neconfigurat: lipsesc ANAF_CLIENT_ID / ANAF_CLIENT_SECRET. Vezi docs/ghid-spv.md.' },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }
  const parsat = BodySchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Date invalide: aștept { id }' }, { status: 400 });
  }

  let factura;
  try {
    factura = citesteFacturi().find((f) => f.id === parsat.data.id);
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea facturilor a eșuat' },
      { status: 500 },
    );
  }
  if (!factura) {
    return NextResponse.json({ eroare: `Nu există factură cu id-ul ${parsat.data.id}` }, { status: 404 });
  }

  try {
    const idIncarcare = await trimiteFactura(genereazaEFacturaXml(factura), factura.furnizor.cui);
    const actualizata = actualizeazaSpv(factura.id, { stare: 'in_curs', idIncarcare, mesaj: null });
    return NextResponse.json({ factura: actualizata });
  } catch (e) {
    const mesaj = e instanceof EroareAnaf ? e.message : 'Trimiterea la ANAF a eșuat';
    actualizeazaSpv(factura.id, { stare: 'eroare', idIncarcare: factura.spv.idIncarcare, mesaj });
    return NextResponse.json({ eroare: mesaj }, { status: 502 });
  }
}
```

```ts
// app/api/spv/stare/route.ts
import { NextResponse } from 'next/server';
import { actualizeazaSpv, citesteFacturi } from '../../../../lib/server/facturi-stocate';
import { EroareAnaf, stareFactura } from '../../../../lib/server/anaf-spv';
import type { Spv } from '../../../../lib/types';

function mapeazaStarea(stareAnaf: string, curent: Spv): Spv {
  if (stareAnaf === 'ok') return { ...curent, stare: 'trimisa', mesaj: null };
  if (stareAnaf === 'nok') {
    return { ...curent, stare: 'eroare', mesaj: 'Respinsă de ANAF — vezi detaliile în SPV.' };
  }
  return { ...curent, stare: 'in_curs' };
}

export async function GET(cerere: Request): Promise<Response> {
  const id = new URL(cerere.url).searchParams.get('id');
  if (!id) return NextResponse.json({ eroare: 'Aștept ?id={idFactura}' }, { status: 400 });

  let factura;
  try {
    factura = citesteFacturi().find((f) => f.id === id);
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea facturilor a eșuat' },
      { status: 500 },
    );
  }
  if (!factura) return NextResponse.json({ eroare: `Nu există factură cu id-ul ${id}` }, { status: 404 });
  if (!factura.spv.idIncarcare) {
    return NextResponse.json({ eroare: 'Factura nu a fost trimisă în SPV' }, { status: 400 });
  }

  try {
    const { stare } = await stareFactura(factura.spv.idIncarcare);
    const actualizata = actualizeazaSpv(id, mapeazaStarea(stare, factura.spv));
    return NextResponse.json({ factura: actualizata });
  } catch (e) {
    // verificarea eșuată NU schimbă starea facturii
    const mesaj = e instanceof EroareAnaf ? e.message : 'Verificarea la ANAF a eșuat';
    return NextResponse.json({ eroare: mesaj }, { status: 502 });
  }
}
```

- [ ] **Step 4: Rulează toată suita — trebuie să treacă**

Run: `npx vitest run`
Expected: PASS tot.

- [ ] **Step 5: Commit**

```bash
git add app/api/spv
git commit -m "API SPV: configurare, autorizare OAuth, trimitere și verificare stare"
```

---

### Task 4: Coloana SPV pe cash-flow + notă pe emitere + ghid + README

**Files:**
- Modify: `app/cash-flow/page.tsx`
- Modify: `app/page.tsx` (o notă sub butoanele de export)
- Modify: `app/globals.css` (2 clase la final)
- Create: `docs/ghid-spv.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: `GET /api/spv/config`, `POST /api/spv/trimite`, `GET /api/spv/stare` (Task 3); `f.spv` pe facturile din `GET /api/facturi` (Task 1).
- Produces: coloană „SPV" în tabelul de pe cash-flow. Fără teste de componentă — verificare manuală la Step 5.

- [ ] **Step 1: Modifică `app/cash-flow/page.tsx`**

1. Stări noi, lângă `const [lunaPachet, setLunaPachet] = useState(lunaTrecuta());`:

```tsx
  const [spvInfo, setSpvInfo] = useState<{ configurat: boolean; autorizat: boolean } | null>(null);
  const [mesajSpv, setMesajSpv] = useState<string | null>(null);
```

2. Efect nou, după `useEffect`-ul cu `incarca()`:

```tsx
  useEffect(() => {
    fetch('/api/spv/config')
      .then((r) => r.json())
      // eslint-disable-next-line react-hooks/set-state-in-effect
      .then((body) => setSpvInfo(body))
      .catch(() => {});
    const parametri = new URLSearchParams(window.location.search);
    const stare = parametri.get('spv');
    if (stare === 'conectat') setMesajSpv('Conectat la SPV. Poți trimite facturile.');
    if (stare === 'eroare') setMesajSpv('Conectarea la SPV a eșuat. Încearcă din nou.');
    if (stare) window.history.replaceState(null, '', '/cash-flow');
  }, []);
```

3. Funcții noi, după `descarcaPachet`:

```tsx
  async function trimiteSpv(id: string) {
    try {
      const r = await fetch('/api/spv/trimite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) setEroare((await r.json()).eroare);
      else setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function verificaSpv(id: string) {
    try {
      const r = await fetch(`/api/spv/stare?id=${id}`);
      if (!r.ok) setEroare((await r.json()).eroare);
      else setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }
```

4. În JSX, sub `{eroare && …}` existent:

```tsx
      {mesajSpv && <p className="avertisment">{mesajSpv}</p>}
      {spvInfo?.configurat && !spvInfo.autorizat && (
        <p className="avertisment">
          SPV e configurat, dar neconectat. <a href="/api/spv/autorizeaza">Conectează-te la SPV</a>
        </p>
      )}
```

5. În `<thead>`, după `<th>Status</th>`:

```tsx
              <th>SPV</th>
```

6. În rândul facturii, după celula de status (cea cu „Marchează încasată"), celulă nouă:

```tsx
                  <td>
                    {f.spv.stare === 'trimisa' && <span className="spv-ok">✓ Trimisă</span>}
                    {f.spv.stare === 'in_curs' && (
                      <>
                        ⏳ În prelucrare{' '}
                        <button type="button" onClick={() => verificaSpv(f.id)}>
                          Verifică
                        </button>
                      </>
                    )}
                    {f.spv.stare === 'eroare' && (
                      <>
                        <span className="spv-eroare" title={f.spv.mesaj ?? undefined}>
                          ✗ Eroare
                        </span>{' '}
                        <button type="button" onClick={() => trimiteSpv(f.id)}>
                          Reîncearcă
                        </button>
                      </>
                    )}
                    {f.spv.stare === 'netrimisa' && (
                      <button
                        type="button"
                        disabled={!spvInfo?.configurat || !spvInfo?.autorizat}
                        title={
                          !spvInfo?.configurat
                            ? 'SPV neconfigurat — vezi docs/ghid-spv.md'
                            : !spvInfo?.autorizat
                              ? 'Conectează-te întâi la SPV (linkul de mai sus)'
                              : undefined
                        }
                        onClick={() => trimiteSpv(f.id)}
                      >
                        Trimite în SPV
                      </button>
                    )}
                  </td>
```

7. Rândul de stare goală: `colSpan={6}` devine `colSpan={7}`.

- [ ] **Step 2: Nota pe emitere**

În `app/page.tsx`, imediat după `</div>`-ul care închide `className="butoane-export"`:

```tsx
      <p className="descriere">
        După emitere, trimite factura în SPV din pagina de cash-flow (coloana SPV).
      </p>
```

- [ ] **Step 3: Stilurile, la finalul `app/globals.css`**

```css
/* Starea SPV pe facturile din cash-flow. */
.spv-ok {
  color: var(--verde-registru);
  font-weight: 600;
}

.spv-eroare {
  color: var(--rosu);
  font-weight: 600;
}
```

- [ ] **Step 4: Ghidul de birocrație**

```markdown
<!-- docs/ghid-spv.md -->
# Ghid: activarea trimiterii automate în SPV

Softul are integrarea gata — mai trebuie doar actele de la ANAF. Pașii, în
ordine:

## 1. Cumpără un certificat digital calificat

De la un furnizor acreditat: certSIGN, DigiSign, AlfaSign sau Trans Sped.
Costă ~40–60 €/an, pe token USB sau în cloud. E semnătura electronică a
firmei tale.

## 2. Înrolează-te în SPV (Spațiul Privat Virtual)

Pe [anaf.ro](https://www.anaf.ro) → Spațiul Privat Virtual → înregistrare
persoană juridică, cu certificatul de la pasul 1. Durează câteva zile
lucrătoare până aprobă ANAF.

## 3. Înregistrează aplicația OAuth

Din contul SPV → secțiunea de administrare aplicații OAuth → înregistrează
o aplicație nouă. La „redirect URI" pune exact:

    http://localhost:3000/api/spv/callback

Primești un `client_id` și un `client_secret`.

## 4. Completează variabilele de mediu

Creează fișierul `.env.local` în rădăcina proiectului (nu intră în git):

    ANAF_CLIENT_ID=client_id-ul primit
    ANAF_CLIENT_SECRET=client_secret-ul primit
    ANAF_MEDIU=test

Repornește aplicația (`npm run dev`).

## 5. Testează pe mediul de test ANAF

Pe pagina de cash-flow apare „Conectează-te la SPV" → te loghezi cu
certificatul → emite o factură de probă → „Trimite în SPV" → butonul
„Verifică" până apare bifa verde. Mediul `test` nu produce facturi reale.

Tot acum se verifică și presupunerile tehnice ale integrării (formatul
exact al răspunsurilor ANAF) — dacă ceva pică, mesajul de eroare spune ce.

## 6. Treci pe producție

Când testul merge: `ANAF_MEDIU=prod` în `.env.local`, repornește. De aici
încolo facturile trimise sunt reale.
```

- [ ] **Step 5: Verificare manuală end-to-end (fără credențiale — starea dezactivată)**

Run: `npm run dev`, apoi:
1. `/cash-flow` cu o factură emisă: coloana SPV arată butonul „Trimite în SPV" dezactivat, cu title-ul care trimite la ghid.
2. Nu apare linkul „Conectează-te la SPV" (nu e configurat).
3. `curl localhost:3000/api/spv/config` → `{ configurat: false, autorizat: false, mediu: "test" }`.
4. `curl -i localhost:3000/api/spv/autorizeaza` → 503 cu mesajul spre ghid.
5. Cu env fals (`ANAF_CLIENT_ID=x ANAF_CLIENT_SECRET=y npm run dev`): linkul „Conectează-te la SPV" apare, butonul rămâne dezactivat cu title-ul „Conectează-te întâi".
6. Pagina de emitere arată nota despre SPV sub butoanele de export.

Expected: toate cele 6 comportamente, fără erori în consolă.

- [ ] **Step 6: README**

În `README.md`, la finalul listei „Ce face acum (MVP)":

```markdown
- Trimitere e-Factura în SPV cu un click, cu stare pe factură (cere
  certificat digital + aplicație OAuth ANAF — pașii în `docs/ghid-spv.md`)
```

Și din „Urmează (din spec)" șterge rândul:

```markdown
- Trimitere automată în SPV (certificat digital + OAuth ANAF)
```

- [ ] **Step 7: Rulează toată suita + lint + build**

Run: `npx vitest run && npm run lint && npm run build`
Expected: teste PASS, lint curat, build ok.

- [ ] **Step 8: Commit**

```bash
git add app/cash-flow/page.tsx app/page.tsx app/globals.css docs/ghid-spv.md README.md
git commit -m "Coloana SPV pe cash-flow, conectarea la ANAF și ghidul de activare"
```
