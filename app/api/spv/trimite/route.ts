import { NextResponse } from 'next/server';
import { z } from 'zod';
import { actualizeazaSpv, citesteFacturi } from '../../../../lib/server/facturi-stocate';
import { genereazaEFacturaXml } from '../../../../lib/export/efactura-xml';
import { EroareAnaf, esteConfigurat, trimiteFactura } from '../../../../lib/server/anaf-spv';

const BodySchema = z.object({ id: z.string() });

export async function POST(cerere: Request): Promise<Response> {
  if (!esteConfigurat()) {
    return NextResponse.json(
      { eroare: 'SPV neconfigurat: lipsesc ANAF_CLIENT_ID / ANAF_CLIENT_SECRET. Vezi docs/ghid-spv.md.' },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }
  const parsat = BodySchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Date invalide: aștept { id }' }, { status: 400 });
  }

  let factura;
  try {
    factura = citesteFacturi().find((f) => f.id === parsat.data.id);
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea facturilor a eșuat' },
      { status: 500 },
    );
  }
  if (!factura) {
    return NextResponse.json({ eroare: `Nu există factură cu id-ul ${parsat.data.id}` }, { status: 404 });
  }
  if (factura.spv.stare === 'trimisa') {
    return NextResponse.json({ eroare: 'Factura e deja trimisă și acceptată în SPV.' }, { status: 409 });
  }

  try {
    const idIncarcare = await trimiteFactura(genereazaEFacturaXml(factura), factura.furnizor.cui);
    const actualizata = actualizeazaSpv(factura.id, { stare: 'in_curs', idIncarcare, mesaj: null });
    return NextResponse.json({ factura: actualizata });
  } catch (e) {
    const mesaj = e instanceof EroareAnaf ? e.message : 'Trimiterea la ANAF a eșuat';
    try {
      actualizeazaSpv(factura.id, { stare: 'eroare', idIncarcare: factura.spv.idIncarcare, mesaj });
    } catch {
      // dacă nici persistarea nu merge, măcar răspunsul 502 duce mesajul mai departe
    }
    return NextResponse.json({ eroare: mesaj }, { status: 502 });
  }
}
