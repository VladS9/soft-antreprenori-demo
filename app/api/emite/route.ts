import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FacturaExtrasaSchema } from '../../../lib/types';
import { genereazaEFacturaXml } from '../../../lib/export/efactura-xml';
import { salveazaFactura } from '../../../lib/server/facturi-stocate';

const BodySchema = z.object({
  factura: FacturaExtrasaSchema,
  proiect: z.string().nullable().optional(),
});

export async function POST(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }

  const parsat = BodySchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Datele facturii sunt incomplete sau invalide' }, { status: 400 });
  }

  const f = parsat.data.factura;
  const proiect = parsat.data.proiect?.trim() || null;

  try {
    salveazaFactura(f, proiect);
  } catch (e) {
    const mesaj = e instanceof Error ? e.message : 'Salvarea facturii a eșuat';
    return NextResponse.json({ eroare: mesaj }, { status: 500 });
  }

  const numeFisier = `efactura-${f.serie ? `${f.serie}-` : ''}${f.numar}.xml`;
  return new Response(genereazaEFacturaXml(f), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${numeFisier}"`,
    },
  });
}
