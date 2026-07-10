import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

type ApelFetch = [string, { method?: string; headers: Record<string, string>; body?: unknown }];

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
  it('conține parametrii OAuth exacți, inclusiv state anti-CSRF', () => {
    const url = new URL(urlAutorizare('stare-123'));
    expect(url.origin + url.pathname).toBe('https://logincert.anaf.ro/anaf-oauth2/v1/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('client-test');
    expect(url.searchParams.get('token_content_type')).toBe('jwt');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:3000/api/spv/callback');
    expect(url.searchParams.get('state')).toBe('stare-123');
  });
});

describe('schimbaCodPeToken', () => {
  it('trimite codul și salvează tokenul pe disc', async () => {
    const fetchFals = vi.fn(async () =>
      raspuns(JSON.stringify({ access_token: 'jwt-nou', refresh_token: 'refresh-nou' }), 200, 'application/json'),
    );
    vi.stubGlobal('fetch', fetchFals);

    await schimbaCodPeToken('cod-123');

    const [url, init] = fetchFals.mock.calls[0] as unknown as ApelFetch;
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
    const [url, init] = fetchFals.mock.calls[0] as unknown as ApelFetch;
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

  it('401 urmat de reîmprospătare respinsă cu 400 → token șters și mesaj de reconectare', async () => {
    scrieTokenValid();
    const fetchFals = vi
      .fn()
      .mockResolvedValueOnce(raspuns('expirat', 401))
      .mockResolvedValueOnce(raspuns('refresh token invalid', 400));
    vi.stubGlobal('fetch', fetchFals);

    await expect(trimiteFactura('<Invoice/>', 'RO14399840')).rejects.toThrow(/reconectează-te/);
    expect(existsSync(caleToken)).toBe(false);
  });
});

describe('stareFactura', () => {
  it('parsează starea ok cu id_descarcare', async () => {
    scrieTokenValid();
    const fetchFals = vi.fn(async () => raspuns(RASPUNS_STARE_OK));
    vi.stubGlobal('fetch', fetchFals);

    const rezultat = await stareFactura('5006096656');

    expect(rezultat).toEqual({ stare: 'ok', idDescarcare: '3008662942' });
    expect((fetchFals.mock.calls[0] as unknown as ApelFetch)[0]).toBe(
      'https://api.anaf.ro/test/FCTEL/rest/stareMesaj?id_incarcare=5006096656',
    );
  });

  it('parsează „in prelucrare" fără id_descarcare', async () => {
    scrieTokenValid();
    vi.stubGlobal('fetch', vi.fn(async () => raspuns(RASPUNS_STARE_PRELUCRARE)));
    expect(await stareFactura('5006096656')).toEqual({ stare: 'in prelucrare', idDescarcare: null });
  });
});
