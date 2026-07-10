import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { esteConfigurat, urlAutorizare } from '../../../../lib/server/anaf-spv';

export async function GET(): Promise<Response> {
  if (!esteConfigurat()) {
    return NextResponse.json(
      { eroare: 'SPV neconfigurat: lipsesc ANAF_CLIENT_ID / ANAF_CLIENT_SECRET. Vezi docs/ghid-spv.md.' },
      { status: 503 },
    );
  }
  const state = randomUUID();
  const raspuns = NextResponse.redirect(urlAutorizare(state), 307);
  raspuns.cookies.set('spv_state', state, { httpOnly: true, sameSite: 'lax', path: '/api/spv', maxAge: 600 });
  return raspuns;
}
