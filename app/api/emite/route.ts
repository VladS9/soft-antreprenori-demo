import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FacturaExtrasaSchema } from '../../../lib/types';
import { genereazaEFacturaXml } from '../../../lib/export/efactura-xml';
import { salveazaFactura } from '../../../lib/server/facturi-stocate';
import { citesteProduse } from '../../../lib/server/produse-stocate';
import { salveazaMiscare } from '../../../lib/server/miscari-stocate';

const BodySchema = z.object({
  // mai strict decât schema de stocare: facturile vechi trebuie să rămână citibile
  factura: FacturaExtrasaSchema.extend({
    dataEmitere: z.iso.date(),
    dataScadenta: z.iso.date().nullable(),
    moneda: z.string().regex(/^[A-Z]{3}$/),
  }),
  proiect: z.string().nullable().optional(),
  produseLinii: z.array(z.string().nullable()).optional(),
  judetClient: z
    .preprocess((v) => (v === '' ? null : v), z.string().trim().regex(/^[A-Za-z]{1,2}$/).nullable())
    .optional(),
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
  const judetClient = parsat.data.judetClient ? parsat.data.judetClient.toUpperCase() : null;

  const produseLinii = parsat.data.produseLinii ?? null;
  if (produseLinii) {
    if (produseLinii.length !== f.linii.length) {
      return NextResponse.json(
        { eroare: 'produseLinii trebuie să aibă câte un element pentru fiecare linie' },
        { status: 400 },
      );
    }
    // validăm produsele ÎNAINTE de orice scriere
    if (produseLinii.some(Boolean)) {
      let idProduse: Set<string>;
      try {
        idProduse = new Set(citesteProduse().map((p) => p.id));
      } catch (e) {
        return NextResponse.json(
          { eroare: e instanceof Error ? e.message : 'Citirea produselor a eșuat' },
          { status: 500 },
        );
      }
      const lipsa = produseLinii.find((id) => id !== null && !idProduse.has(id));
      if (lipsa) {
        return NextResponse.json({ eroare: `Nu există produs cu id-ul ${lipsa}` }, { status: 400 });
      }
    }
  }

  try {
    salveazaFactura(f, proiect, produseLinii, judetClient);
  } catch (e) {
    const mesaj = e instanceof Error ? e.message : 'Salvarea facturii a eșuat';
    return NextResponse.json({ eroare: mesaj }, { status: 500 });
  }

  if (produseLinii) {
    const motiv = `Factura ${f.serie ? `${f.serie}-` : ''}${f.numar}`;
    try {
      produseLinii.forEach((idProdus, i) => {
        if (!idProdus || f.linii[i].cantitate <= 0) return;
        salveazaMiscare({
          produsId: idProdus,
          tip: 'iesire',
          cantitate: f.linii[i].cantitate,
          data: f.dataEmitere,
          motiv,
        });
      });
    } catch {
      // ponytail: emiterea primează — discrepanța de stoc se corectează manual din /stocuri
    }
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
