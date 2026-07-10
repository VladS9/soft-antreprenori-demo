import { describe, it, expect } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import { genereazaSagaXml } from './saga';
import type { FacturaExtrasa } from '../types';

const FACTURA: FacturaExtrasa = {
  furnizor: { nume: 'FURNIZOR & CO SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT DEMO SRL', cui: 'RO18547290' },
  serie: 'FCT',
  numar: '123',
  dataEmitere: '2026-06-15',
  dataScadenta: '2026-07-15',
  linii: [
    { descriere: 'Servicii consultanta', cantitate: 2, pretUnitar: 500, cotaTVA: 21, valoare: 1000, tva: 210 },
    { descriere: 'Carti', cantitate: 3, pretUnitar: 100, cotaTVA: 11, valoare: 300, tva: 33 },
  ],
  totaluriPerCota: [
    { cota: 21, baza: 1000, tva: 210 },
    { cota: 11, baza: 300, tva: 33 },
  ],
  totalFaraTVA: 1300,
  totalTVA: 243,
  total: 1543,
  moneda: 'RON',
  incredereScazuta: [],
};

describe('genereazaSagaXml', () => {
  it('generează XML de import Saga cu antet și linii', () => {
    const xml = genereazaSagaXml([FACTURA]);
    const doc = new XMLParser().parse(xml);
    const f = doc.Facturi.Factura;
    expect(f.Antet.FurnizorNume).toBe('FURNIZOR & CO SRL');
    expect(f.Antet.FurnizorCIF).toBe('RO14399840');
    expect(f.Antet.ClientNume).toBe('CLIENT DEMO SRL');
    expect(f.Antet.ClientCIF).toBe('RO18547290');
    expect(f.Antet.FacturaNumar).toBe('FCT 123');
    expect(f.Antet.FacturaData).toBe('15.06.2026');
    expect(f.Antet.FacturaScadenta).toBe('15.07.2026');
    expect(f.Antet.FacturaMoneda).toBe('RON');
    const linii = f.Detalii.Continut.Linie;
    expect(linii).toHaveLength(2);
    expect(linii[0]).toMatchObject({
      LinieNrCrt: 1,
      Descriere: 'Servicii consultanta',
      Cantitate: 2,
      Pret: 500,
      Valoare: 1000,
      ProcTVA: 21,
      TVA: 210,
    });
    expect(linii[1].ProcTVA).toBe(11);
  });

  it('generează câte un element Factura per factură', () => {
    const xml = genereazaSagaXml([FACTURA, { ...FACTURA, numar: '124', serie: null }]);
    const doc = new XMLParser().parse(xml);
    expect(doc.Facturi.Factura).toHaveLength(2);
    expect(doc.Facturi.Factura[1].Antet.FacturaNumar).toBe(124);
  });

  it('escapează caracterele speciale XML în textele libere', () => {
    const xml = genereazaSagaXml([FACTURA]);
    expect(xml).toContain('FURNIZOR &amp; CO SRL');
    expect(xml).not.toContain('FURNIZOR & CO');
  });
  it('diacriticele cu virgulă devin cu sedilă — Saga/FoxPro e pe Windows-1250', () => {
    const xml = genereazaSagaXml([
      { ...FACTURA, client: { nume: 'ȚESĂTORIA ARGEȘ șț SRL', cui: 'RO18547290' } },
    ]);
    expect(xml).toContain('ŢESĂTORIA ARGEŞ şţ SRL');
    expect(xml).not.toMatch(/[ȘșȚț]/);
  });

  it('cu conturi → element Cont pe liniile care îl au', () => {
    const xml = genereazaSagaXml([FACTURA], ['704', null]);
    const linii = new XMLParser().parse(xml).Facturi.Factura.Detalii.Continut.Linie;
    expect(linii[0].Cont).toBe(704);
    expect(linii[1].Cont).toBeUndefined();
  });

  it('fără conturi → XML identic cu comportamentul vechi (fără Cont)', () => {
    const xml = genereazaSagaXml([FACTURA]);
    expect(xml).not.toContain('<Cont>');
  });

  it('cu judeteClienti → ClientJudet după ClientCIF', () => {
    const xml = genereazaSagaXml([FACTURA], undefined, ['AB']);
    const antet = new XMLParser().parse(xml).Facturi.Factura.Antet;
    expect(antet.ClientJudet).toBe('AB');
    expect(xml).toContain('</ClientCIF><ClientJudet>AB</ClientJudet>');
  });

  it('fără judeteClienti → fără element ClientJudet', () => {
    expect(genereazaSagaXml([FACTURA])).not.toContain('<ClientJudet>');
  });
});
