import { NextResponse } from 'next/server';
import { actualizeazaSpv, citesteFacturi } from '../../../../lib/server/facturi-stocate';
import { EroareAnaf, esteConfigurat, stareFactura } from '../../../../lib/server/anaf-spv';
import type { Spv } from '../../../../lib/types';

function mapeazaStarea(stareAnaf: string, curent: Spv): Spv {
  if (stareAnaf === 'ok') return { ...curent, stare: 'trimisa', mesaj: null };
  if (stareAnaf === 'nok') {
    return { ...curent, stare: 'eroare', mesaj: 'Respinsă de ANAF — vezi detaliile în SPV.' };
  }
  return { ...curent, stare: 'in_curs' };
}

export async function GET(cerere: Request): Promise<Response> {
  if (!esteConfigurat()) {
    return NextResponse.json(
      { eroare: 'SPV neconfigurat: lipsesc ANAF_CLIENT_ID / ANAF_CLIENT_SECRET. Vezi docs/ghid-spv.md.' },
      { status: 503 },
    );
  }
  const id = new URL(cerere.url).searchParams.get('id');
  if (!id) return NextResponse.json({ eroare: 'Aștept ?id={idFactura}' }, { status: 400 });

  let factura;
  try {
    factura = citesteFacturi().find((f) => f.id === id);
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea facturilor a eșuat' },
      { status: 500 },
    );
  }
  if (!factura) return NextResponse.json({ eroare: `Nu există factură cu id-ul ${id}` }, { status: 404 });
  if (!factura.spv.idIncarcare) {
    return NextResponse.json({ eroare: 'Factura nu a fost trimisă în SPV' }, { status: 400 });
  }

  try {
    const { stare } = await stareFactura(factura.spv.idIncarcare);
    const actualizata = actualizeazaSpv(id, mapeazaStarea(stare, factura.spv));
    return NextResponse.json({ factura: actualizata });
  } catch (e) {
    // verificarea eșuată NU schimbă starea facturii
    const mesaj = e instanceof EroareAnaf ? e.message : 'Verificarea la ANAF a eșuat';
    return NextResponse.json({ eroare: mesaj }, { status: 502 });
  }
}
