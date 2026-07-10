import { NextResponse } from 'next/server';
import { z } from 'zod';
import { citesteMiscari, salveazaMiscare } from '../../../lib/server/miscari-stocate';
import { citesteProduse } from '../../../lib/server/produse-stocate';

function mesajEroare(e: unknown, implicit: string): string {
  return e instanceof Error ? e.message : implicit;
}

export async function GET(): Promise<Response> {
  try {
    return NextResponse.json({ miscari: citesteMiscari() });
  } catch (e) {
    return NextResponse.json({ eroare: mesajEroare(e, 'Citirea mișcărilor a eșuat') }, { status: 500 });
  }
}

const PostSchema = z.object({
  produsId: z.string(),
  tip: z.enum(['intrare', 'iesire']),
  cantitate: z.number().positive(),
  data: z.iso.date(),
  motiv: z.string().trim().min(1),
});

export async function POST(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }
  const parsat = PostSchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json(
      { eroare: 'Date invalide: aștept { produsId, tip intrare/iesire, cantitate > 0, data ISO, motiv }' },
      { status: 400 },
    );
  }
  try {
    if (!citesteProduse().some((p) => p.id === parsat.data.produsId)) {
      return NextResponse.json(
        { eroare: `Nu există produs cu id-ul ${parsat.data.produsId}` },
        { status: 404 },
      );
    }
    return NextResponse.json({ miscare: salveazaMiscare(parsat.data) }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ eroare: mesajEroare(e, 'Salvarea mișcării a eșuat') }, { status: 500 });
  }
}
