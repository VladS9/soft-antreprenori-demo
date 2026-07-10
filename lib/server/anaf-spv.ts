import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
  // fișier de credențiale: doar proprietarul îl poate citi
  writeFileSync(temp, JSON.stringify(token, null, 2), { encoding: 'utf-8', mode: 0o600 });
  renameSync(temp, cale);
}

export function urlAutorizare(state: string): string {
  const c = config();
  const parametri = new URLSearchParams({
    response_type: 'code',
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    token_content_type: 'jwt',
    state,
  });
  return `${URL_AUTHORIZE}?${parametri}`;
}

async function cereToken(parametri: URLSearchParams, esteReimprospatare = false): Promise<void> {
  const c = config();
  parametri.set('client_id', c.clientId);
  parametri.set('client_secret', c.clientSecret);
  parametri.set('token_content_type', 'jwt');
  const r = await fetch(URL_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: parametri.toString(),
  });
  if (!r.ok) {
    if (esteReimprospatare && r.status >= 400 && r.status < 500) {
      rmSync(caleToken(), { force: true });
      throw new EroareAnaf('Sesiunea SPV a expirat — reconectează-te la SPV din pagina de cash-flow.');
    }
    throw new EroareAnaf(`ANAF a răspuns ${r.status} la cererea de token`);
  }
  const date = await r.json();
  if (!date.access_token || !date.refresh_token) {
    throw new EroareAnaf('Răspunsul ANAF la cererea de token nu conține token-urile așteptate');
  }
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
  await cereToken(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token.refreshToken }), true);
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
  const r = await cereAutentificata(`${bazaRest()}/upload?standard=UBL&cif=${encodeURIComponent(cif)}`, {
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
  const r = await cereAutentificata(`${bazaRest()}/stareMesaj?id_incarcare=${encodeURIComponent(idIncarcare)}`, {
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
