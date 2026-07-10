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
