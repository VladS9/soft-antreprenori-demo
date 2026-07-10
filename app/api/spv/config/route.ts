import { NextResponse } from 'next/server';
import { esteAutorizat, esteConfigurat } from '../../../../lib/server/anaf-spv';

export async function GET(): Promise<Response> {
  return NextResponse.json({
    configurat: esteConfigurat(),
    autorizat: esteAutorizat(),
    mediu: process.env.ANAF_MEDIU === 'prod' ? 'prod' : 'test',
  });
}
