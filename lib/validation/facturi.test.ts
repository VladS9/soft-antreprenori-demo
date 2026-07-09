import { describe, it, expect } from 'vitest';
import { valideazaFactura } from './facturi';
import type { FacturaExtrasa } from '../types';

function facturaOk(): FacturaExtrasa {
  return {
    furnizor: { nume: 'SC Exemplu SRL', cui: 'RO18547290' },
    client: { nume: 'SC Client SRL', cui: '12345674' },
    serie: 'ABC',
    numar: '1001',
    dataEmitere: '2026-06-15',
    dataScadenta: null,
    linii: [
      { descriere: 'Servicii', cantitate: 1, pretUnitar: 100, cotaTVA: 21, valoare: 100, tva: 21 },
    ],
    totaluriPerCota: [{ cota: 21, baza: 100, tva: 21 }],
    totalFaraTVA: 100,
    totalTVA: 21,
    total: 121,
    moneda: 'RON',
    incredereScazuta: [],
  };
}

describe('valideazaFactura', () => {
  it('factura corectă nu produce erori', () => {
    expect(valideazaFactura(facturaOk())).toEqual([]);
  });

  it('CUI furnizor invalid → roșu pe furnizor.cui', () => {
    const f = facturaOk();
    f.furnizor.cui = '12345678';
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'furnizor.cui', nivel: 'rosu' }),
    );
  });

  it('cotă TVA în afara setului → roșu pe linia respectivă', () => {
    const f = facturaOk();
    f.linii[0].cotaTVA = 13;
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'linii[0].cotaTVA', nivel: 'rosu' }),
    );
  });

  it('sumă linii ≠ totalFaraTVA → roșu pe totalFaraTVA', () => {
    const f = facturaOk();
    f.totalFaraTVA = 150;
    f.total = 171;
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'totalFaraTVA', nivel: 'rosu' }),
    );
  });

  it('toleranța de 0.01 nu declanșează eroare', () => {
    const f = facturaOk();
    f.totalFaraTVA = 100.01;
    f.total = 121.01;
    expect(valideazaFactura(f)).toEqual([]);
  });

  it('totalFaraTVA + totalTVA ≠ total → roșu pe total', () => {
    const f = facturaOk();
    f.total = 999;
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(expect.objectContaining({ camp: 'total', nivel: 'rosu' }));
  });

  it('dată în viitor → roșu pe dataEmitere', () => {
    const f = facturaOk();
    f.dataEmitere = '2099-01-01';
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'dataEmitere', nivel: 'rosu' }),
    );
  });

  it('dată neparsabilă → roșu pe dataEmitere', () => {
    const f = facturaOk();
    f.dataEmitere = 'nu-e-data';
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'dataEmitere', nivel: 'rosu' }),
    );
  });

  it('totaluriPerCota nepotrivit cu liniile → roșu pe totaluriPerCota[i]', () => {
    const f = facturaOk();
    // totaluriPerCota pretinde cotă 19%, dar linia reală e 21%
    f.totaluriPerCota = [{ cota: 19, baza: 100, tva: 21 }];
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'totaluriPerCota[0]', nivel: 'rosu' }),
    );
  });

  it('include anomaliile de cotă/perioadă: 19% pe factură din 2026 → galben', () => {
    const f = facturaOk();
    f.linii = [{ descriere: 'X', cantitate: 1, pretUnitar: 100, cotaTVA: 19, valoare: 100, tva: 19 }];
    f.totaluriPerCota = [{ cota: 19, baza: 100, tva: 19 }];
    f.totalTVA = 19;
    f.total = 119;
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'linii[0].cotaTVA', nivel: 'galben' }),
    );
  });

  it('cota istorică 24% pe factură din 2014 nu e roșu', () => {
    const f = facturaOk();
    f.dataEmitere = '2014-05-10';
    f.linii = [{ descriere: 'X', cantitate: 1, pretUnitar: 100, cotaTVA: 24, valoare: 100, tva: 24 }];
    f.totaluriPerCota = [{ cota: 24, baza: 100, tva: 24 }];
    f.totalTVA = 24;
    f.total = 124;
    const erori = valideazaFactura(f);
    expect(erori.filter((e) => e.nivel === 'rosu')).toEqual([]);
  });

  it('incredereScazuta → galben pe calea raportată', () => {
    const f = facturaOk();
    f.incredereScazuta = ['furnizor.cui'];
    const erori = valideazaFactura(f);
    expect(erori).toContainEqual(
      expect.objectContaining({ camp: 'furnizor.cui', nivel: 'galben' }),
    );
  });
});
