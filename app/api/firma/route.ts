import { NextResponse } from 'next/server';
import { cautaFirmaAnaf } from '../../../lib/server/anaf-firma';

export async function GET(cerere: Request): Promise<NextResponse> {
  const cui = new URL(cerere.url).searchParams.get('cui') ?? '';
  if (!cui.replace(/\D/g, '')) {
    return NextResponse.json({ eroare: 'Lipsește parametrul cui' }, { status: 400 });
  }
  const firma = await cautaFirmaAnaf(cui);
  if (!firma) {
    return NextResponse.json(
      { eroare: 'CUI-ul nu a fost găsit la ANAF sau serviciul nu răspunde' },
      { status: 404 },
    );
  }
  return NextResponse.json({ firma });
}
