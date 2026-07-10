import type { FacturaExtrasa } from '../types';

/**
 * Generează XML în formatul de import Saga (Fișier → Import date → Facturi XML).
 * Structura: <Facturi><Factura><Antet>…</Antet><Detalii><Continut><Linie>…
 * Datele calendaristice sunt în format zz.ll.aaaa, cum așteaptă Saga.
 * VERIFICAT PE INSTALARE REALĂ (Saga C 3.0.604, 2026-07-10): importul din
 * Diverse → Import date intră în Ieșiri (FurnizorCIF = CIF-ul firmei),
 * cu linii multiple, cantități zecimale, cotele 21% și 11%, totaluri
 * corecte. Numele fișierului TREBUIE să fie F_<cif>_<nr>_<data>.xml —
 * scanner-ul de import ignoră alte nume. Contul contabil (704/707) e
 * completat de contabil la primul import al unui articol (decizie a lui);
 * Saga îl reține în nomenclator. Diacriticele se convertesc la sedilă
 * (vezi sedila()) — FoxPro e pe Windows-1250. Testat și cu XML codat
 * efectiv windows-1250: importul Saga transliterează oricum Ş/Ţ în S/T
 * (păstrează Î/Ă) — limita e la ei, nu la noi; numele ies lizibile,
 * fără „?". Nu are rost encoder cp1250 în aplicație.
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

export function genereazaSagaXml(
  facturi: FacturaExtrasa[],
  conturi?: (string | null)[],
  judeteClienti?: (string | null)[],
): string {
  const blocuri = facturi.map((f, j) => {
    const antet = [
      el('FurnizorNume', f.furnizor.nume),
      el('FurnizorCIF', f.furnizor.cui),
      el('ClientNume', f.client.nume),
      el('ClientCIF', f.client.cui),
      ...(judeteClienti?.[j] ? [el('ClientJudet', judeteClienti[j] as string)] : []),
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
          ...(conturi?.[i] ? [el('Cont', conturi[i] as string)] : []),
          '</Linie>',
        ].join(''),
      )
      .join('');

    return `<Factura><Antet>${antet}</Antet><Detalii><Continut>${linii}</Continut></Detalii></Factura>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<Facturi>${blocuri.join('')}</Facturi>`;
}
