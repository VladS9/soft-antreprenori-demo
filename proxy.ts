import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Anti-CSRF: browserul trimite Origin la orice cerere care modifică date.
// Dacă vine de pe alt site decât aplicația, o respingem. Cererile fără Origin
// (curl, scripturi) trec — nu pornesc dintr-o pagină străină.
export function proxy(cerere: NextRequest): NextResponse {
  const origine = cerere.headers.get('origin');
  if (cerere.method === 'GET' || cerere.method === 'HEAD' || origine === null) {
    return NextResponse.next();
  }
  const gazda = URL.canParse(origine) ? new URL(origine).host : null;
  if (gazda === null || gazda !== cerere.headers.get('host')) {
    return NextResponse.json({ eroare: 'Cerere respinsă: vine de pe alt site.' }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: '/api/:path*' };
