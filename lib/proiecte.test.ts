import { describe, expect, it } from 'vitest';
import type { Cheltuiala, FacturaEmisa } from './types';
import { peProiecte } from './proiecte';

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

function cheltuiala(schimbari: Partial<Cheltuiala>): Cheltuiala {
  return {
    id: 'ch-test',
    proiect: 'Amenajare Popescu',
    descriere: 'Materiale',
    furnizor: null,
    suma: 40,
    data: '2026-07-09',
    areXml: false,
    ...schimbari,
  };
}

describe('peProiecte', () => {
  it('nimic → listă goală', () => {
    expect(peProiecte([], [])).toEqual([]);
  });

  it('agregă venituri (fără TVA) și cheltuieli pe proiect', () => {
    const facturi = [
      factura({ id: 'a', proiect: 'Amenajare Popescu', totalFaraTVA: 100 }),
      factura({ id: 'b', proiect: 'Amenajare Popescu', totalFaraTVA: 50 }),
      factura({ id: 'c', proiect: 'Zugrăvit Ionescu', totalFaraTVA: 200 }),
    ];
    const cheltuieli = [
      cheltuiala({ id: 'x', proiect: 'Amenajare Popescu', suma: 40 }),
      cheltuiala({ id: 'y', proiect: 'Amenajare Popescu', suma: 10.5 }),
    ];
    expect(peProiecte(facturi, cheltuieli)).toEqual([
      { proiect: 'Amenajare Popescu', venituri: 150, cheltuieli: 50.5, profit: 99.5, marja: 66.3 },
      { proiect: 'Zugrăvit Ionescu', venituri: 200, cheltuieli: 0, profit: 200, marja: 100 },
    ]);
  });

  it('facturile fără proiect nu apar', () => {
    expect(peProiecte([factura({ proiect: null })], [])).toEqual([]);
  });

  it('proiect doar cu cheltuieli → venituri 0, profit negativ, marjă null', () => {
    expect(peProiecte([], [cheltuiala({ suma: 40 })])).toEqual([
      { proiect: 'Amenajare Popescu', venituri: 0, cheltuieli: 40, profit: -40, marja: null },
    ]);
  });

  it('sortare alfabetică după proiect', () => {
    const rezultat = peProiecte(
      [factura({ id: 'a', proiect: 'Zugrăvit' }), factura({ id: 'b', proiect: 'Amenajare' })],
      [],
    );
    expect(rezultat.map((r) => r.proiect)).toEqual(['Amenajare', 'Zugrăvit']);
  });
});
