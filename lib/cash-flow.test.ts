import { describe, expect, it } from 'vitest';
import type { FacturaEmisa } from './types';
import { esteRestanta, peLuni, totaluri } from './cash-flow';

function factura(schimbari: Partial<FacturaEmisa>): FacturaEmisa {
  return {
    id: 'id-test',
    dataIncasarii: null,
    proiect: null,
    furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
    client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
    serie: 'FM',
    numar: '1',
    dataEmitere: '2026-07-09',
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

describe('totaluri', () => {
  it('listă goală → zerouri', () => {
    expect(totaluri([])).toEqual({ emis: 0, incasat: 0, deIncasat: 0 });
  });

  it('sumă emis, încasat și diferența', () => {
    const facturi = [
      factura({ id: 'a', total: 121 }),
      factura({ id: 'b', total: 100, dataIncasarii: '2026-07-10' }),
      factura({ id: 'c', total: 50.5 }),
    ];
    expect(totaluri(facturi)).toEqual({ emis: 271.5, incasat: 100, deIncasat: 171.5 });
  });

  it('rotunjește la 2 zecimale (fără erori de virgulă mobilă)', () => {
    const facturi = [factura({ id: 'a', total: 0.1 }), factura({ id: 'b', total: 0.2 })];
    expect(totaluri(facturi).emis).toBe(0.3);
  });
});

describe('peLuni', () => {
  it('grupează după luna emiterii, sortat cronologic', () => {
    const facturi = [
      factura({ id: 'a', dataEmitere: '2026-07-09', total: 121 }),
      factura({ id: 'b', dataEmitere: '2026-06-15', total: 100, dataIncasarii: '2026-06-20' }),
      factura({ id: 'c', dataEmitere: '2026-07-20', total: 79, dataIncasarii: '2026-08-01' }),
    ];
    expect(peLuni(facturi)).toEqual([
      { luna: '2026-06', emis: 100, incasat: 100 },
      { luna: '2026-07', emis: 200, incasat: 79 },
    ]);
  });

  it('listă goală → nicio lună', () => {
    expect(peLuni([])).toEqual([]);
  });
});

describe('esteRestanta', () => {
  it('neîncasată cu scadența depășită → restantă', () => {
    expect(esteRestanta(factura({ dataScadenta: '2026-07-01' }), '2026-07-09')).toBe(true);
  });

  it('încasată → nu e restantă, oricare ar fi scadența', () => {
    const f = factura({ dataScadenta: '2026-07-01', dataIncasarii: '2026-07-05' });
    expect(esteRestanta(f, '2026-07-09')).toBe(false);
  });

  it('fără scadență → nu e restantă', () => {
    expect(esteRestanta(factura({ dataScadenta: null }), '2026-07-09')).toBe(false);
  });

  it('scadența chiar azi → încă nu e restantă', () => {
    expect(esteRestanta(factura({ dataScadenta: '2026-07-09' }), '2026-07-09')).toBe(false);
  });
});
