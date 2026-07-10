import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../../../lib/types';
import { actualizeazaSpv, citesteFacturi, salveazaFactura } from '../../../lib/server/facturi-stocate';
import { GET as configGET } from './config/route';
import { GET as autorizeazaGET } from './autorizeaza/route';
import { GET as callbackGET } from './callback/route';
import { POST as trimitePOST } from './trimite/route';
import { GET as stareGET } from './stare/route';

type ApelFetch = [string, { method?: string; headers: Record<string, string>; body?: unknown }];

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

const RASPUNS_STARE_NOK =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="nok"/>';

const RASPUNS_STARE_PRELUCRARE =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="in prelucrare"/>';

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
  it('redirecționează spre ANAF cu parametrii OAuth și setează cookie state anti-CSRF', async () => {
    const raspuns = await autorizeazaGET();
    expect(raspuns.status).toBe(307);
    expect(raspuns.headers.get('Location')).toContain('logincert.anaf.ro/anaf-oauth2/v1/authorize');
    expect(raspuns.headers.get('Location')).toContain('state=');
    expect(raspuns.headers.get('Set-Cookie')).toContain('spv_state=');
  });

  it('neconfigurat → 503 cu trimitere la ghid', async () => {
    delete process.env.ANAF_CLIENT_ID;
    const raspuns = await autorizeazaGET();
    expect(raspuns.status).toBe(503);
    expect((await raspuns.json()).eroare).toContain('ghid');
  });
});

describe('GET /api/spv/callback', () => {
  it('cod valid + state potrivit → salvează tokenul și redirecționează cu spv=conectat', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const raspuns = await callbackGET(
      new Request('http://localhost:3000/api/spv/callback?code=cod-123&state=stare-abc', {
        headers: { Cookie: 'spv_state=stare-abc' },
      }),
    );
    expect(raspuns.status).toBe(307);
    expect(raspuns.headers.get('Location')).toContain('/cash-flow?spv=conectat');
  });

  it('fără cod → redirecționează cu spv=eroare', async () => {
    const raspuns = await callbackGET(new Request('http://localhost:3000/api/spv/callback'));
    expect(raspuns.headers.get('Location')).toContain('/cash-flow?spv=eroare');
  });

  it('state lipsă sau nepotrivit → redirecționează cu spv=eroare, fără apel la ANAF', async () => {
    const fetchFals = vi.fn();
    vi.stubGlobal('fetch', fetchFals);

    const raspunsNepotrivit = await callbackGET(
      new Request('http://localhost:3000/api/spv/callback?code=cod-123&state=stare-gresita', {
        headers: { Cookie: 'spv_state=stare-buna' },
      }),
    );
    expect(raspunsNepotrivit.headers.get('Location')).toContain('/cash-flow?spv=eroare');

    const raspunsLipsa = await callbackGET(
      new Request('http://localhost:3000/api/spv/callback?code=cod-123'),
    );
    expect(raspunsLipsa.headers.get('Location')).toContain('/cash-flow?spv=eroare');

    expect(fetchFals).not.toHaveBeenCalled();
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
    const [url, init] = fetchFals.mock.calls[0] as unknown as ApelFetch;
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

  it('factură deja trimisă → 409, fără apel la ANAF', async () => {
    autorizeaza();
    const emisa = salveazaFactura(facturaTest);
    actualizeazaSpv(emisa.id, { stare: 'trimisa', idIncarcare: '123', mesaj: null });
    const fetchFals = vi.fn();
    vi.stubGlobal('fetch', fetchFals);

    const raspuns = await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: emisa.id }));

    expect(raspuns.status).toBe(409);
    expect((await raspuns.json()).eroare).toContain('deja trimisă');
    expect(fetchFals).not.toHaveBeenCalled();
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

  it('neconfigurat → 503', async () => {
    delete process.env.ANAF_CLIENT_ID;
    const raspuns = await stareGET(new Request('http://test/api/spv/stare?id=x'));
    expect(raspuns.status).toBe(503);
  });

  it('nok → starea eroare cu mesaj de respingere', async () => {
    autorizeaza();
    const emisa = salveazaFactura(facturaTest);
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml(RASPUNS_UPLOAD_OK)));
    await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: emisa.id }));
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml(RASPUNS_STARE_NOK)));

    const raspuns = await stareGET(new Request(`http://test/api/spv/stare?id=${emisa.id}`));

    expect((await raspuns.json()).factura.spv.stare).toBe('eroare');
    expect(citesteFacturi()[0].spv.mesaj).toContain('Respinsă');
  });

  it('in prelucrare → starea rămâne in_curs', async () => {
    autorizeaza();
    const emisa = salveazaFactura(facturaTest);
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml(RASPUNS_UPLOAD_OK)));
    await trimitePOST(cerereJson('http://test/api/spv/trimite', { id: emisa.id }));
    vi.stubGlobal('fetch', vi.fn(async () => raspunsXml(RASPUNS_STARE_PRELUCRARE)));

    const raspuns = await stareGET(new Request(`http://test/api/spv/stare?id=${emisa.id}`));

    expect((await raspuns.json()).factura.spv.stare).toBe('in_curs');
  });
});
