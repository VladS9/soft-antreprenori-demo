import { describe, it, expect } from 'vitest';
import { gasesteDuplicate, verificaAnomaliiTva } from './anomalii';
import type { FacturaExtrasa } from '../types';

function factura(sup: Partial<FacturaExtrasa> = {}): FacturaExtrasa {
  return {
    furnizor: { nume: 'F SRL', cui: 'RO14399840' },
    client: { nume: 'C SRL', cui: 'RO18547290' },
    serie: 'A',
    numar: '100',
    dataEmitere: '2026-06-15',
    dataScadenta: null,
    linii: [
      { descriere: 'X', cantitate: 1, pretUnitar: 100, cotaTVA: 21, valoare: 100, tva: 21 },
    ],
    totaluriPerCota: [{ cota: 21, baza: 100, tva: 21 }],
    totalFaraTVA: 100,
    totalTVA: 21,
    total: 121,
    moneda: 'RON',
    incredereScazuta: [],
    ...sup,
  };
}

describe('gasesteDuplicate', () => {
  it('marchează ambele facturi cu același furnizor + serie/număr', () => {
    const rez = gasesteDuplicate([
      { id: 'a', nume: 'a.pdf', factura: factura() },
      { id: 'b', nume: 'b.xml', factura: factura() },
    ]);
    expect(rez.get('a')![0].nivel).toBe('rosu');
    expect(rez.get('a')![0].camp).toBe('numar');
    expect(rez.get('a')![0].mesaj).toContain('b.xml');
    expect(rez.get('b')![0].mesaj).toContain('a.pdf');
  });

  it('ignoră numerele egale de la furnizori diferiți', () => {
    const rez = gasesteDuplicate([
      { id: 'a', nume: 'a.pdf', factura: factura() },
      { id: 'b', nume: 'b.pdf', factura: factura({ furnizor: { nume: 'Alt', cui: 'RO18547290' } }) },
    ]);
    expect(rez.size).toBe(0);
  });

  it('normalizează seria și numărul (spații, majuscule, zerouri de umplere)', () => {
    const rez = gasesteDuplicate([
      { id: 'a', nume: 'a.pdf', factura: factura({ serie: 'a', numar: '0100' }) },
      { id: 'b', nume: 'b.pdf', factura: factura({ serie: ' A', numar: '100 ' }) },
    ]);
    expect(rez.size).toBe(2);
  });
});

describe('verificaAnomaliiTva', () => {
  it('cota 19% pe factură emisă după august 2025 → galben', () => {
    const erori = verificaAnomaliiTva(
      factura({
        dataEmitere: '2026-06-15',
        linii: [{ descriere: 'X', cantitate: 1, pretUnitar: 100, cotaTVA: 19, valoare: 100, tva: 19 }],
      }),
    );
    expect(erori.some((e) => e.camp === 'linii[0].cotaTVA' && e.nivel === 'galben')).toBe(true);
  });

  it('cota 21% pe factură din 2024 → galben', () => {
    const erori = verificaAnomaliiTva(factura({ dataEmitere: '2024-03-10' }));
    expect(erori.some((e) => e.camp === 'linii[0].cotaTVA' && e.nivel === 'galben')).toBe(true);
  });

  it('cota corectă pentru perioadă → nimic', () => {
    expect(verificaAnomaliiTva(factura())).toEqual([]);
    expect(
      verificaAnomaliiTva(
        factura({
          dataEmitere: '2024-03-10',
          linii: [{ descriere: 'X', cantitate: 1, pretUnitar: 100, cotaTVA: 19, valoare: 100, tva: 19 }],
        }),
      ),
    ).toEqual([]);
  });

  it('TVA-ul liniei nu corespunde cu valoare × cotă → galben', () => {
    const erori = verificaAnomaliiTva(
      factura({
        linii: [{ descriere: 'X', cantitate: 1, pretUnitar: 100, cotaTVA: 21, valoare: 100, tva: 15 }],
      }),
    );
    expect(erori.some((e) => e.camp === 'linii[0].tva' && e.nivel === 'galben')).toBe(true);
  });

  it('tolerează rotunjirea de un ban', () => {
    const erori = verificaAnomaliiTva(
      factura({
        linii: [{ descriere: 'X', cantitate: 1, pretUnitar: 33.33, cotaTVA: 21, valoare: 33.33, tva: 7.0 }],
      }),
    );
    expect(erori).toEqual([]);
  });
});
