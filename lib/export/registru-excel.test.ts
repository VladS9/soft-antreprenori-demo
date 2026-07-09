import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import type { RandRegistru } from '../pachet-contabil';
import { genereazaRegistruExcel } from './registru-excel';

async function citeste(buffer: Buffer): Promise<ExcelJS.Worksheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const foaie = wb.getWorksheet('Registru');
  if (!foaie) throw new Error('Lipsește foaia Registru');
  return foaie;
}

const randuri: RandRegistru[] = [
  { data: '2026-06-05', tip: 'incasare', document: 'Factura FM-1', partener: 'CLIENT SRL', suma: 121 },
  { data: '2026-06-20', tip: 'plata', document: 'Gresie', partener: 'DEDEMAN SRL', suma: 40 },
];

describe('genereazaRegistruExcel', () => {
  it('round-trip: rândurile și totalurile se citesc înapoi corect', async () => {
    const foaie = await citeste(await genereazaRegistruExcel(randuri, 121, 40, '2026-06'));

    // rândul 1: titlul conține luna
    expect(String(foaie.getRow(1).getCell(1).value)).toContain('2026-06');
    // rândul 4: antetul
    expect(foaie.getRow(4).getCell(1).value).toBe('Data');
    expect(foaie.getRow(4).getCell(5).value).toBe('Încasare');
    // rândul 5: încasarea — data în format Saga, suma pe coloana Încasare
    expect(foaie.getRow(5).getCell(1).value).toBe('05.06.2026');
    expect(foaie.getRow(5).getCell(2).value).toBe('Încasare');
    expect(foaie.getRow(5).getCell(4).value).toBe('CLIENT SRL');
    expect(foaie.getRow(5).getCell(5).value).toBe(121);
    // rândul 6: plata — suma pe coloana Plată, Încasare goală
    expect(foaie.getRow(6).getCell(6).value).toBe(40);
    expect(foaie.getRow(6).getCell(5).value).toBeNull();
    // rândul 7: totalurile
    expect(foaie.getRow(7).getCell(4).value).toBe('Total');
    expect(foaie.getRow(7).getCell(5).value).toBe(121);
    expect(foaie.getRow(7).getCell(6).value).toBe(40);
  });

  it('nota despre TVA apare în antet', async () => {
    const foaie = await citeste(await genereazaRegistruExcel(randuri, 121, 40, '2026-06'));
    expect(String(foaie.getRow(2).getCell(1).value)).toMatch(/TVA/);
  });
});
