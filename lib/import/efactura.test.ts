import { describe, it, expect } from 'vitest';
import { parseazaEFactura } from './efactura';

const XML_VALID = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>FCT 123</cbc:ID>
  <cbc:IssueDate>2026-06-15</cbc:IssueDate>
  <cbc:DueDate>2026-07-15</cbc:DueDate>
  <cbc:DocumentCurrencyCode>RON</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party>
    <cac:PartyTaxScheme><cbc:CompanyID>RO14399840</cbc:CompanyID></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>FURNIZOR TEST SRL</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party>
    <cac:PartyTaxScheme><cbc:CompanyID>RO18547290</cbc:CompanyID></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>CLIENT DEMO SRL</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="RON">243.00</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="RON">1000.00</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="RON">210.00</cbc:TaxAmount>
      <cac:TaxCategory><cbc:Percent>21</cbc:Percent></cac:TaxCategory>
    </cac:TaxSubtotal>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="RON">300.00</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="RON">33.00</cbc:TaxAmount>
      <cac:TaxCategory><cbc:Percent>11</cbc:Percent></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:TaxExclusiveAmount currencyID="RON">1300.00</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="RON">1543.00</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="RON">1543.00</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity unitCode="H87">2</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="RON">1000.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Servicii consultanta</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:Percent>21</cbc:Percent></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="RON">500.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
  <cac:InvoiceLine>
    <cbc:ID>2</cbc:ID>
    <cbc:InvoicedQuantity unitCode="H87">3</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="RON">300.00</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>Carti</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:Percent>11</cbc:Percent></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="RON">100.00</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</Invoice>`;

describe('parseazaEFactura', () => {
  it('extrage o factură completă din XML UBL cu namespace-uri', () => {
    const f = parseazaEFactura(XML_VALID);
    expect(f.furnizor).toEqual({ nume: 'FURNIZOR TEST SRL', cui: 'RO14399840' });
    expect(f.client).toEqual({ nume: 'CLIENT DEMO SRL', cui: 'RO18547290' });
    expect(f.numar).toBe('FCT 123');
    expect(f.serie).toBeNull();
    expect(f.dataEmitere).toBe('2026-06-15');
    expect(f.dataScadenta).toBe('2026-07-15');
    expect(f.moneda).toBe('RON');
    expect(f.totalFaraTVA).toBe(1300);
    expect(f.totalTVA).toBe(243);
    expect(f.total).toBe(1543);
    expect(f.totaluriPerCota).toEqual([
      { cota: 21, baza: 1000, tva: 210 },
      { cota: 11, baza: 300, tva: 33 },
    ]);
    expect(f.linii).toHaveLength(2);
    expect(f.linii[0]).toEqual({
      descriere: 'Servicii consultanta',
      cantitate: 2,
      pretUnitar: 500,
      cotaTVA: 21,
      valoare: 1000,
      tva: 210,
    });
    expect(f.incredereScazuta).toEqual([]);
  });

  it('acceptă factură cu o singură linie (element unic, nu array)', () => {
    const xml = XML_VALID.replace(
      /<cac:InvoiceLine>\s*<cbc:ID>2<\/cbc:ID>[\s\S]*?<\/cac:InvoiceLine>/,
      '',
    );
    const f = parseazaEFactura(xml);
    expect(f.linii).toHaveLength(1);
    expect(f.linii[0].descriere).toBe('Servicii consultanta');
  });

  it('aruncă eroare clară pe XML care nu e factură UBL', () => {
    expect(() => parseazaEFactura('<root><ceva/></root>')).toThrow(/nu pare a fi o e-Factur/i);
  });

  it('aruncă eroare pe XML invalid sintactic', () => {
    expect(() => parseazaEFactura('nu e xml deloc <<<')).toThrow();
  });
});
