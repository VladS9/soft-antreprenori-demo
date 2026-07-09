import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { genereazaExcel } from './excel';
import type { FacturaExtrasa } from '../types';

function factura(numar: string, cota: number, baza: number, tva: number): FacturaExtrasa {
  return {
    furnizor: { nume: `Furnizor ${numar}`, cui: 'RO18547290' },
    client: { nume: 'Client SRL', cui: '12345674' },
    serie: 'AB',
    numar,
    dataEmitere: '2026-06-15',
    dataScadenta: null,
    linii: [
      { descriere: 'Produs', cantitate: 1, pretUnitar: baza, cotaTVA: cota, valoare: baza, tva },
    ],
    totaluriPerCota: [{ cota, baza, tva }],
    totalFaraTVA: baza,
    totalTVA: tva,
    total: baza + tva,
    moneda: 'RON',
    incredereScazuta: [],
  };
}

async function citeste(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  return wb;
}

describe('genereazaExcel', () => {
  it('creează ambele sheet-uri cu antete corecte', async () => {
    const wb = await citeste(await genereazaExcel([factura('1', 21, 100, 21)]));
    const jurnal = wb.getWorksheet('Jurnal cumpărări');
    const linii = wb.getWorksheet('Linii facturi');
    expect(jurnal).toBeDefined();
    expect(linii).toBeDefined();
    expect(jurnal!.getCell('A1').value).toBe('Nr. crt.');
    expect(jurnal!.getCell('F1').value).toBe('Cota 21%');
    expect(jurnal!.getCell('F2').value).toBe('Bază');
    expect(jurnal!.getCell('G2').value).toBe('TVA');
    expect(jurnal!.getCell('H1').value).toBe('Total');
  });

  it('pune baza pe coloana cotei corecte', async () => {
    const wb = await citeste(await genereazaExcel([factura('1', 11, 200, 22)]));
    const jurnal = wb.getWorksheet('Jurnal cumpărări')!;
    // rândul 3 = prima factură (antetul ocupă rândurile 1-2); singura cotă din date e 11%
    expect(jurnal.getCell('F1').value).toBe('Cota 11%');
    expect(jurnal.getCell('F3').value).toBe(200);
    expect(jurnal.getCell('G3').value).toBe(22);
    expect(jurnal.getCell('H3').value).toBe(222);
  });

  it('rândul TOTAL însumează facturile', async () => {
    const wb = await citeste(
      await genereazaExcel([factura('1', 21, 100, 21), factura('2', 21, 50, 10.5)]),
    );
    const jurnal = wb.getWorksheet('Jurnal cumpărări')!;
    // rândurile 3-4 = facturi, rândul 5 = TOTAL
    expect(jurnal.getCell('A5').value).toBe('TOTAL');
    expect(jurnal.getCell('F5').value).toBeCloseTo(150, 2);
    expect(jurnal.getCell('H5').value).toBeCloseTo(181.5, 2);
  });

  it('sheet-ul de linii conține fiecare linie de factură', async () => {
    const wb = await citeste(await genereazaExcel([factura('7', 21, 100, 21)]));
    const linii = wb.getWorksheet('Linii facturi')!;
    expect(linii.getCell('A2').value).toBe('AB/7');
    expect(linii.getCell('B2').value).toBe('Produs');
    expect(linii.getCell('F2').value).toBe(100);
  });

  it('derivă totalurile din linii, ignorând un totaluriPerCota greșit', async () => {
    const f = factura('1', 21, 100, 21);
    // totaluriPerCota "halucinat" pretinde cotă 19%, dar linia reală e 21%
    f.totaluriPerCota = [{ cota: 19, baza: 999, tva: 999 }];
    const wb = await citeste(await genereazaExcel([f]));
    const jurnal = wb.getWorksheet('Jurnal cumpărări')!;
    // coloanele vin din LINII, nu din totaluriPerCota: doar Cota 21% există
    expect(jurnal.getCell('F1').value).toBe('Cota 21%');
    expect(jurnal.getCell('F3').value).toBe(100);
    expect(jurnal.getCell('G3').value).toBe(21);
    // cota 19% "halucinată" nu produce nicio coloană
    expect(jurnal.getCell('H1').value).toBe('Total');
  });
});

describe('cote istorice', () => {
  it('cota 24% (facturi vechi) primește coloană proprie', async () => {
    const wb = await citeste(await genereazaExcel([factura('1', 24, 9833.49, 2360.04)]));
    const jurnal = wb.getWorksheet('Jurnal cumpărări')!;
    // singura cotă din date e 24% — o pereche de coloane, fără coloane goale
    expect(jurnal.getCell('F1').value).toBe('Cota 24%');
    expect(jurnal.getCell('F3').value).toBeCloseTo(9833.49, 2);
    expect(jurnal.getCell('G3').value).toBeCloseTo(2360.04, 2);
    expect(jurnal.getCell('H1').value).toBe('Total');
  });
});
