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
