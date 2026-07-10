import { NextResponse } from 'next/server';
import { schimbaCodPeToken } from '../../../../lib/server/anaf-spv';

function citesteStareDinCookie(cerere: Request): string | null {
  const antet = cerere.headers.get('cookie') ?? '';
  const potrivire = antet.match(/(?:^|;\s*)spv_state=([^;]+)/);
  return potrivire ? potrivire[1] : null;
}

export async function GET(cerere: Request): Promise<Response> {
  const url = new URL(cerere.url);
  const acasa = new URL('/cash-flow', url.origin);
  const cod = url.searchParams.get('code');
  const stareCerere = url.searchParams.get('state');
  const stareCookie = citesteStareDinCookie(cerere);

  // fără state anti-CSRF valid, nu apelăm deloc ANAF
  if (!cod || !stareCerere || !stareCookie || stareCerere !== stareCookie) {
    acasa.searchParams.set('spv', 'eroare');
    return NextResponse.redirect(acasa, 307);
  }

  try {
    await schimbaCodPeToken(cod);
    acasa.searchParams.set('spv', 'conectat');
    const raspuns = NextResponse.redirect(acasa, 307);
    raspuns.cookies.delete({ name: 'spv_state', path: '/api/spv' });
    return raspuns;
  } catch {
    acasa.searchParams.set('spv', 'eroare');
    return NextResponse.redirect(acasa, 307);
  }
}
