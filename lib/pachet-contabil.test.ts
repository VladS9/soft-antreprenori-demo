import { describe, expect, it } from 'vitest';
import type { Cheltuiala, FacturaEmisa } from './types';
import { miscariLuna } from './pachet-contabil';

function factura(schimbari: Partial<FacturaEmisa>): FacturaEmisa {
  return {
    id: 'id-test',
    dataIncasarii: null,
    proiect: null,
    furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
    client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
    serie: 'FM',
    numar: '1',
    dataEmitere: '2026-06-15',
    dataScadenta: null,
    linii: [],
    totaluriPerCota: [],
    totalFaraTVA: 100,
    totalTVA: 21,
    total: 121,
    moneda: 'RON',
    incredereScazuta: [],
    spv: { stare: 'netrimisa' as const, idIncarcare: null, mesaj: null },
    produseLinii: null,
    judetClient: null,
    ...schimbari,
  };
}

function cheltuiala(schimbari: Partial<Cheltuiala>): Cheltuiala {
  return {
    id: 'ch-test',
    proiect: 'Amenajare',
    descriere: 'Gresie',
    furnizor: 'DEDEMAN SRL',
    suma: 40,
    data: '2026-06-20',
    areXml: false,
    ...schimbari,
  };
}

describe('miscariLuna', () => {
  it('nimic → gol peste tot', () => {
    expect(miscariLuna([], [], '2026-06')).toEqual({
      emiseInLuna: [],
      randuriRegistru: [],
      totalIncasari: 0,
      totalPlati: 0,
    });
  });

  it('emiseInLuna respectă granițele lunii (31.05 nu, 01.06 și 30.06 da, 01.07 nu)', () => {
    const facturi = [
      factura({ id: 'a', dataEmitere: '2026-05-31' }),
      factura({ id: 'b', dataEmitere: '2026-06-01' }),
      factura({ id: 'c', dataEmitere: '2026-06-30' }),
      factura({ id: 'd', dataEmitere: '2026-07-01' }),
    ];
    expect(miscariLuna(facturi, [], '2026-06').emiseInLuna.map((f) => f.id)).toEqual(['b', 'c']);
  });

  it('încasarea intră în luna dataIncasarii, nu a emiterii, cu suma cu TVA', () => {
    const facturi = [
      factura({ id: 'a', dataEmitere: '2026-05-10', dataIncasarii: '2026-06-05', total: 121 }),
    ];
    const m = miscariLuna(facturi, [], '2026-06');
    expect(m.emiseInLuna).toEqual([]);
    expect(m.randuriRegistru).toEqual([
      {
        data: '2026-06-05',
        tip: 'incasare',
        document: 'Factura FM-1',
        partener: 'CLIENT SRL',
        suma: 121,
      },
    ]);
    expect(m.totalIncasari).toBe(121);
  });

  it('factură fără serie → documentul e doar numărul', () => {
    const facturi = [factura({ serie: null, numar: '7', dataIncasarii: '2026-06-05' })];
    expect(miscariLuna(facturi, [], '2026-06').randuriRegistru[0].document).toBe('Factura 7');
  });

  it('plățile vin din cheltuielile lunii; furnizor lipsă → „—"', () => {
    const cheltuieli = [
      cheltuiala({ id: 'x', data: '2026-06-20', suma: 40 }),
      cheltuiala({ id: 'y', data: '2026-06-25', suma: 10.5, furnizor: null }),
      cheltuiala({ id: 'z', data: '2026-07-01', suma: 99 }),
    ];
    const m = miscariLuna([], cheltuieli, '2026-06');
    expect(m.randuriRegistru).toHaveLength(2);
    expect(m.randuriRegistru[1]).toEqual({
      data: '2026-06-25',
      tip: 'plata',
      document: 'Gresie',
      partener: '—',
      suma: 10.5,
    });
    expect(m.totalPlati).toBe(50.5);
  });

  it('sortare cronologică; la aceeași dată încasarea înaintea plății', () => {
    const facturi = [factura({ dataIncasarii: '2026-06-20', total: 121 })];
    const cheltuieli = [
      cheltuiala({ id: 'x', data: '2026-06-20' }),
      cheltuiala({ id: 'y', data: '2026-06-05' }),
    ];
    const m = miscariLuna(facturi, cheltuieli, '2026-06');
    expect(m.randuriRegistru.map((r) => `${r.data} ${r.tip}`)).toEqual([
      '2026-06-05 plata',
      '2026-06-20 incasare',
      '2026-06-20 plata',
    ]);
  });

  it('totalurile se rotunjesc la 2 zecimale', () => {
    const cheltuieli = [
      cheltuiala({ id: 'x', suma: 0.1 }),
      cheltuiala({ id: 'y', suma: 0.2 }),
    ];
    expect(miscariLuna([], cheltuieli, '2026-06').totalPlati).toBe(0.3);
  });
});
