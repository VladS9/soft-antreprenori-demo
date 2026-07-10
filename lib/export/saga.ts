import type { FacturaExtrasa } from '../types';

/**
 * Generează XML în formatul de import Saga (Fișier → Import date → Facturi XML).
 * Structura: <Facturi><Factura><Antet>…</Antet><Detalii><Continut><Linie>…
 * Datele calendaristice sunt în format zz.ll.aaaa, cum așteaptă Saga.
 * Structura și numele elementelor confirmate cu manualul oficial Saga C
 * (manual.sagasoft.ro, „Import date", verificat 2026-07-10): ierarhia
 * Facturi>Factura>Antet+Detalii>Continut>Linie și toate tag-urile de aici
 * apar în lista oficială; direcția Ieșiri e dată de FurnizorCIF = CIF-ul
 * firmei. Rămâne de făcut un import de probă într-o instalare reală.
 */

// Saga (FoxPro, Windows-1250) nu cunoaște Ș/Ț „cu virgulă" (U+0218–021B) —
// doar varianta veche cu sedilă; fără conversie apar „?" la import.
function sedila(s: string): string {
  return s.replace(/Ș/g, 'Ş').replace(/ș/g, 'ş').replace(/Ț/g, 'Ţ').replace(/ț/g, 'ţ');
}

function escapeXml(s: string): string {
  return sedila(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function dataSaga(iso: string | null): string {
  if (!iso) return '';
  const [an, luna, zi] = iso.split('-');
  return `${zi}.${luna}.${an}`;
}

function el(nume: string, valoare: string | number): string {
  const v = typeof valoare === 'number' ? String(valoare) : escapeXml(valoare);
  return `<${nume}>${v}</${nume}>`;
}

export function genereazaSagaXml(facturi: FacturaExtrasa[]): string {
  const blocuri = facturi.map((f) => {
    const antet = [
      el('FurnizorNume', f.furnizor.nume),
      el('FurnizorCIF', f.furnizor.cui),
      el('ClientNume', f.client.nume),
      el('ClientCIF', f.client.cui),
      el('FacturaNumar', f.serie ? `${f.serie} ${f.numar}` : f.numar),
      el('FacturaData', dataSaga(f.dataEmitere)),
      el('FacturaScadenta', dataSaga(f.dataScadenta)),
      el('FacturaMoneda', f.moneda),
    ].join('');

    const linii = f.linii
      .map((l, i) =>
        [
          '<Linie>',
          el('LinieNrCrt', i + 1),
          el('Descriere', l.descriere),
          el('UM', 'BUC'),
          el('Cantitate', l.cantitate),
          el('Pret', l.pretUnitar),
          el('Valoare', l.valoare),
          el('ProcTVA', l.cotaTVA),
          el('TVA', l.tva),
          '</Linie>',
        ].join(''),
      )
      .join('');

    return `<Factura><Antet>${antet}</Antet><Detalii><Continut>${linii}</Continut></Detalii></Factura>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<Facturi>${blocuri.join('')}</Facturi>`;
}
