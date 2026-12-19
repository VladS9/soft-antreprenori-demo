import { NextResponse } from 'next/server';
import JSZip from 'jszip';
import { z } from 'zod';
import { citesteFacturi } from '../../../lib/server/facturi-stocate';
import { citesteCheltuieli } from '../../../lib/server/cheltuieli-stocate';
import { citesteProduse } from '../../../lib/server/produse-stocate';
import { citesteXmlPrimit } from '../../../lib/server/facturi-primite';
import { miscariLuna } from '../../../lib/pachet-contabil';
import { dataSaga, genereazaSagaXml } from '../../../lib/export/saga';
import { genereazaRegistruExcel } from '../../../lib/export/registru-excel';
import { parseazaEFactura } from '../../../lib/import/efactura';
import type { FacturaExtrasa } from '../../../lib/types';

const LunaSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

// Convenția Saga (verificată pe instalare reală): scanner-ul de import listează
// doar fișiere numite F_<codfiscal>_<numar>_<data>.xml.
function numeFisierSaga(f: FacturaExtrasa): string {
  const cif = f.furnizor.cui.trim().replace(/^ro/i, '');
  const numar = `${f.serie ? `${f.serie}-` : ''}${f.numar}`.replace(/[^\p{L}\p{N}-]/gu, '-');
  // CUI-ul și data pot veni din XML-ul unui furnizor: fără separatori de cale în ZIP
  return `F_${cif}_${numar}_${dataSaga(f.dataEmitere)}.xml`.replace(/[^\p{L}\p{N}._-]/gu, '-');
}

export async function GET(cerere: Request): Promise<Response> {
  const parsat = LunaSchema.safeParse(new URL(cerere.url).searchParams.get('luna'));
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Lună invalidă: aștept ?luna=YYYY-MM' }, { status: 400 });
  }
  const luna = parsat.data;

  let facturi, cheltuieli, produse;
  try {
    facturi = citesteFacturi();
    cheltuieli = citesteCheltuieli();
    produse = citesteProduse();
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea datelor a eșuat' },
      { status: 500 },
    );
  }
  const miscari = miscariLuna(facturi, cheltuieli, luna);

  const contProdus = new Map(produse.map((p) => [p.id, p.contVanzare]));

  if (miscari.emiseInLuna.length === 0 && miscari.randuriRegistru.length === 0) {
    return NextResponse.json({ eroare: `Nicio mișcare în luna ${luna}.` }, { status: 404 });
  }

  const zip = new JSZip();
  for (const f of miscari.emiseInLuna) {
    const conturi = f.produseLinii?.map((id) => (id ? (contProdus.get(id) ?? null) : null));
    zip.file(numeFisierSaga(f), genereazaSagaXml([f], conturi, [f.judetClient]));
  }
  // Intrările: cheltuielile lunii cu XML e-Factura, convertite în format Saga.
  // FurnizorCIF ≠ CIF-ul firmei → Saga le importă automat în Intrări.
  for (const c of cheltuieli) {
    if (!c.areXml || !c.data.startsWith(luna)) continue;
    const xml = citesteXmlPrimit(c.id);
    if (!xml) continue; // fișier lipsă — cheltuiala rămâne doar în registru
    let facturaPrimita: FacturaExtrasa;
    try {
      facturaPrimita = parseazaEFactura(xml);
    } catch {
      continue; // XML necitibil — cheltuiala rămâne doar în registru
    }
    // fără CIF de furnizor numele ar ieși F__… și scanner-ul Saga l-ar ignora
    if (!facturaPrimita.furnizor.cui) continue;
    zip.file(numeFisierSaga(facturaPrimita), genereazaSagaXml([facturaPrimita]));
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
