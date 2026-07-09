import ExcelJS from 'exceljs';
import type { FacturaExtrasa, LinieFactura } from '../types';

const COTE_STANDARD = [21, 11, 19, 9, 5];
const FORMAT_NUMERIC = '#,##0.00';

/**
 * Doar cotele care apar efectiv în facturile exportate — fără coloane goale.
 * Cotele standard păstrează ordinea din formular (21, 11, 19, 9, 5);
 * cotele istorice (24%, 20%, 0%...) se adaugă după, descrescător.
 */
function coteDinFacturi(facturi: FacturaExtrasa[]): number[] {
  const prezente = new Set<number>();
  for (const f of facturi) {
    for (const l of f.linii) prezente.add(l.cotaTVA);
  }
  const standard = COTE_STANDARD.filter((c) => prezente.has(c));
  const extra = Array.from(prezente)
    .filter((c) => !COTE_STANDARD.includes(c))
    .sort((a, b) => b - a);
  return [...standard, ...extra];
}

interface AgregatCota {
  cota: number;
  baza: number;
  tva: number;
}

function agregaPerCota(linii: LinieFactura[]): AgregatCota[] {
  const map = new Map<number, AgregatCota>();
  for (const l of linii) {
    const existent = map.get(l.cotaTVA);
    if (existent) {
      existent.baza += l.valoare;
      existent.tva += l.tva;
    } else {
      map.set(l.cotaTVA, { cota: l.cotaTVA, baza: l.valoare, tva: l.tva });
    }
  }
  return Array.from(map.values());
}

export async function genereazaExcel(facturi: FacturaExtrasa[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();

  // Sheet 1: Jurnal cumpărări — antet pe două rânduri, ca formularul tipizat:
  // rândul 1: coloanele fixe (unite vertical) + cota TVA (unită peste Bază+TVA); rândul 2: Bază / TVA
  const jurnal = wb.addWorksheet('Jurnal cumpărări');
  const cote = coteDinFacturi(facturi);
  const nrColoane = 5 + cote.length * 2 + 1;

  const rand1: string[] = ['Nr. crt.', 'Dată', 'Serie/Nr.', 'Furnizor', 'CUI furnizor'];
  const rand2: string[] = ['', '', '', '', ''];
  for (const cota of cote) {
    rand1.push(`Cota ${cota}%`, '');
    rand2.push('Bază', 'TVA');
  }
  rand1.push('Total');
  rand2.push('');
  jurnal.addRow(rand1);
  jurnal.addRow(rand2);

  for (const c of [1, 2, 3, 4, 5, nrColoane]) jurnal.mergeCells(1, c, 2, c);
  for (let i = 0; i < cote.length; i++) {
    const c = 6 + i * 2;
    jurnal.mergeCells(1, c, 1, c + 1);
  }

  const bordura = {
    top: { style: 'thin' as const },
    bottom: { style: 'thin' as const },
    left: { style: 'thin' as const },
    right: { style: 'thin' as const },
  };
  for (const rowN of [1, 2]) {
    const row = jurnal.getRow(rowN);
    row.font = { bold: true };
    row.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = 1; c <= nrColoane; c++) {
      const celula = row.getCell(c);
      celula.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } };
      celula.border = bordura;
    }
  }
  jurnal.views = [{ state: 'frozen', ySplit: 2 }];

  const sume = new Array<number>(nrColoane).fill(0);

  facturi.forEach((f, i) => {
    const rand: (string | number)[] = [
      i + 1,
      f.dataEmitere,
      f.serie ? `${f.serie}/${f.numar}` : f.numar,
      f.furnizor.nume,
      f.furnizor.cui,
    ];
    const agregat = agregaPerCota(f.linii);
    for (const cota of cote) {
      const t = agregat.find((x) => x.cota === cota);
      rand.push(t?.baza ?? 0, t?.tva ?? 0);
    }
    rand.push(f.total);
    const rowData = jurnal.addRow(rand);
    for (let c = 1; c <= nrColoane; c++) rowData.getCell(c).border = bordura;

    for (let c = 5; c < rand.length; c++) sume[c] += rand[c] as number;
  });

  const randTotal: (string | number)[] = ['TOTAL', '', '', '', ''];
  for (let c = 5; c < nrColoane; c++) randTotal.push(Number(sume[c].toFixed(2)));
  const r = jurnal.addRow(randTotal);
  r.font = { bold: true };
  for (let c = 1; c <= nrColoane; c++) r.getCell(c).border = bordura;

  for (let c = 6; c <= nrColoane; c++) {
    jurnal.getColumn(c).numFmt = FORMAT_NUMERIC;
    jurnal.getColumn(c).width = 12;
  }
  jurnal.getColumn(2).width = 12;
  jurnal.getColumn(3).width = 14;
  jurnal.getColumn(4).width = 30;
  jurnal.getColumn(5).width = 14;

  // Sheet 2: Linii facturi
  const linii = wb.addWorksheet('Linii facturi');
  linii.addRow(['Factură', 'Descriere', 'Cantitate', 'Preț unitar', 'Cotă TVA', 'Valoare', 'TVA']);
  linii.getRow(1).font = { bold: true };
  for (const f of facturi) {
    const id = f.serie ? `${f.serie}/${f.numar}` : f.numar;
    for (const l of f.linii) {
      linii.addRow([id, l.descriere, l.cantitate, l.pretUnitar, l.cotaTVA, l.valoare, l.tva]);
    }
  }
  linii.getColumn(2).width = 40;
  for (const c of [4, 6, 7]) linii.getColumn(c).numFmt = FORMAT_NUMERIC;

  return Buffer.from(await wb.xlsx.writeBuffer());
}
