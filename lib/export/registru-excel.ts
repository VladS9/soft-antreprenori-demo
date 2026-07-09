import ExcelJS from 'exceljs';
import type { RandRegistru } from '../pachet-contabil';
import { dataSaga } from './saga';

const FORMAT_NUMERIC = '#,##0.00';

export async function genereazaRegistruExcel(
  randuri: RandRegistru[],
  totalIncasari: number,
  totalPlati: number,
  luna: string,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const foaie = wb.addWorksheet('Registru');

  foaie.addRow([`Registru de casă și bancă — luna ${luna}`]).font = { bold: true };
  foaie.addRow(['Notă: plățile provin din cheltuieli și sunt fără TVA; sold inițial necompletat.']);
  foaie.addRow([]);
  foaie.addRow(['Data', 'Tip', 'Document', 'Partener', 'Încasare', 'Plată']).font = { bold: true };

  for (const r of randuri) {
    foaie.addRow([
      dataSaga(r.data),
      r.tip === 'incasare' ? 'Încasare' : 'Plată',
      r.document,
      r.partener,
      r.tip === 'incasare' ? r.suma : null,
      r.tip === 'plata' ? r.suma : null,
    ]);
  }

  foaie.addRow(['', '', '', 'Total', totalIncasari, totalPlati]).font = { bold: true };

  foaie.getColumn(3).width = 40;
  foaie.getColumn(4).width = 30;
  foaie.getColumn(5).numFmt = FORMAT_NUMERIC;
  foaie.getColumn(6).numFmt = FORMAT_NUMERIC;

  return Buffer.from(await wb.xlsx.writeBuffer());
}
