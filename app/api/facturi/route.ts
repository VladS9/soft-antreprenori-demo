import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  FacturaInexistenta,
  citesteFacturi,
  marcheazaIncasata,
} from '../../../lib/server/facturi-stocate';

function mesajEroare(e: unknown, implicit: string): string {
  return e instanceof Error ? e.message : implicit;
}

export async function GET(): Promise<Response> {
  try {
    return NextResponse.json({ facturi: citesteFacturi() });
  } catch (e) {
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Citirea facturilor a eșuat') },
      { status: 500 },
    );
  }
}

const PatchSchema = z.object({
  id: z.string(),
  dataIncasarii: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dată ISO în formatul YYYY-MM-DD').nullable(),
});

export async function PATCH(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }

  const parsat = PatchSchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json(
      { eroare: 'Date invalide: aștept { id, dataIncasarii: dată ISO în YYYY-MM-DD sau null }' },
      { status: 400 },
    );
  }

  try {
    const factura = marcheazaIncasata(parsat.data.id, parsat.data.dataIncasarii);
    return NextResponse.json({ factura });
  } catch (e) {
    const status = e instanceof FacturaInexistenta ? 404 : 500;
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Actualizarea facturii a eșuat') },
      { status },
    );
  }
}
