import { NextResponse } from 'next/server';
import JSZip from 'jszip';
import { z } from 'zod';
import { citesteFacturi } from '../../../lib/server/facturi-stocate';
import { citesteCheltuieli } from '../../../lib/server/cheltuieli-stocate';
import { miscariLuna } from '../../../lib/pachet-contabil';
import { dataSaga, genereazaSagaXml } from '../../../lib/export/saga';
import { genereazaRegistruExcel } from '../../../lib/export/registru-excel';

const LunaSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export async function GET(cerere: Request): Promise<Response> {
  const parsat = LunaSchema.safeParse(new URL(cerere.url).searchParams.get('luna'));
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Lună invalidă: aștept ?luna=YYYY-MM' }, { status: 400 });
  }
  const luna = parsat.data;

  let miscari;
  try {
    miscari = miscariLuna(citesteFacturi(), citesteCheltuieli(), luna);
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea datelor a eșuat' },
      { status: 500 },
    );
  }

  if (miscari.emiseInLuna.length === 0 && miscari.randuriRegistru.length === 0) {
    return NextResponse.json({ eroare: `Nicio mișcare în luna ${luna}.` }, { status: 404 });
  }

  const zip = new JSZip();
  // Convenția Saga (verificată pe instalare reală): scanner-ul de import listează
  // doar fișiere numite F_<codfiscal>_<numar>_<data>.xml — deci câte un XML per factură.
  for (const f of miscari.emiseInLuna) {
    const cif = f.furnizor.cui.trim().replace(/^ro/i, '');
    const numar = `${f.serie ? `${f.serie}-` : ''}${f.numar}`.replace(/[^\p{L}\p{N}-]/gu, '-');
    zip.file(`F_${cif}_${numar}_${dataSaga(f.dataEmitere)}.xml`, genereazaSagaXml([f]));
  }
  if (miscari.randuriRegistru.length > 0) {
    zip.file(
      `registru-casa-${luna}.xlsx`,
      await genereazaRegistruExcel(
        miscari.randuriRegistru,
        miscari.totalIncasari,
        miscari.totalPlati,
        luna,
      ),
    );
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="pachet-contabil-${luna}.zip"`,
    },
  });
}
