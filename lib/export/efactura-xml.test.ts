import { describe, it, expect } from 'vitest';
import { genereazaEFacturaXml } from './efactura-xml';
import { parseazaEFactura } from '../import/efactura';
import type { FacturaExtrasa } from '../types';

const FACTURA: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT & PARTENERI SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '42',
  dataEmitere: '2026-07-09',
  dataScadenta: '2026-08-08',
  linii: [
    { descriere: 'Servicii web', cantitate: 2, pretUnitar: 500, cotaTVA: 21, valoare: 1000, tva: 210 },
    { descriere: 'Carti tehnice', cantitate: 3, pretUnitar: 100, cotaTVA: 11, valoare: 300, tva: 33 },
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

describe('genereazaEFacturaXml', () => {
  it('rotund complet: XML-ul generat e citit înapoi de parserul e-Factura fără pierderi', () => {
    const xml = genereazaEFacturaXml(FACTURA);
    const citita = parseazaEFactura(xml);
    expect(citita.furnizor).toEqual(FACTURA.furnizor);
    expect(citita.client).toEqual(FACTURA.client);
    expect(citita.numar).toBe('FM 42');
    expect(citita.dataEmitere).toBe('2026-07-09');
    expect(citita.dataScadenta).toBe('2026-08-08');
    expect(citita.linii).toEqual(FACTURA.linii);
    expect(citita.totaluriPerCota).toEqual(FACTURA.totaluriPerCota);
    expect(citita.totalFaraTVA).toBe(1300);
    expect(citita.totalTVA).toBe(243);
    expect(citita.total).toBe(1543);
    expect(citita.moneda).toBe('RON');
  });

  it('datele și moneda sunt scăpate — nu pot introduce elemente în XML', () => {
    const xml = genereazaEFacturaXml({
      ...FACTURA,
      dataEmitere: '2026-07-09<rau/>',
      dataScadenta: '2026-08-08<rau/>',
      moneda: 'RON"><rau/>',
    });
    expect(xml).not.toContain('<rau/>');
  });

  it('conține elementele CIUS-RO obligatorii', () => {
    const xml = genereazaEFacturaXml(FACTURA);
    expect(xml).toContain('CustomizationID');
    expect(xml).toContain('urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1');
    expect(xml).toContain('<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>');
    expect(xml).toContain('TaxScheme');
  });

  it('escapează caracterele speciale', () => {
    const xml = genereazaEFacturaXml(FACTURA);
    expect(xml).toContain('CLIENT &amp; PARTENERI SRL');
  });

  it('factura fără scadență nu emite DueDate', () => {
    const xml = genereazaEFacturaXml({ ...FACTURA, dataScadenta: null });
    expect(xml).not.toContain('DueDate');
  });
});
