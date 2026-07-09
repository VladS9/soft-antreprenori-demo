import { createHmac } from 'crypto';

/**
 * Limită zilnică de extracții AI, ținută într-un cookie semnat HMAC — pe
 * Vercel fiecare cerere poate nimeri altă instanță serverless, deci memoria
 * procesului nu e de încredere. Cookie-ul e verificabil pe orice instanță.
 * Un cookie șters ocolește limita; pentru pilot e plasă contra risipei de
 * credit, nu zid de securitate. XML-urile e-Factura nu trec pe aici.
 */

const LIMITA_PE_ZI = 5;

function semnatura(zi: string, numar: number, secret: string): string {
  return createHmac('sha256', secret).update(`${zi}|${numar}`).digest('hex').slice(0, 32);
}

function parseaza(cookie: string, secret: string): { zi: string; numar: number } | null {
  const parti = cookie.split('.');
  if (parti.length !== 3) return null;
  const [zi, numarBrut, semn] = parti;
  const numar = Number(numarBrut);
  if (!Number.isInteger(numar) || numar < 1) return null;
  if (semn !== semnatura(zi, numar, secret)) return null;
  return { zi, numar };
}

export function evalueazaLimita(
  cookie: string | undefined,
  secret: string,
): { permis: boolean; cookieNou?: string } {
  const azi = new Date().toISOString().slice(0, 10);
  const stare = cookie ? parseaza(cookie, secret) : null;

  const numarCurent = stare && stare.zi === azi ? stare.numar : 0;
  if (numarCurent >= LIMITA_PE_ZI) return { permis: false };

  const numarNou = numarCurent + 1;
  return { permis: true, cookieNou: `${azi}.${numarNou}.${semnatura(azi, numarNou, secret)}` };
}
