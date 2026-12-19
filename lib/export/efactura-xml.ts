import type { FacturaExtrasa } from '../types';

/**
 * Generează XML e-Factura (UBL 2.1, profil CIUS-RO) pentru factura emisă —
 * fișierul pe care antreprenorul îl urcă manual în SPV. Oglinda parserului
 * din lib/import/efactura.ts: orice factură generată aici trebuie să fie
 * citită înapoi de parser fără pierderi (testul de rotund complet).
 */

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function suma(n: number): string {
  return n.toFixed(2);
}

function parte(eticheta: string, nume: string, cui: string): string {
  return `<cac:Accounting${eticheta}Party><cac:Party>
    <cac:PartyTaxScheme><cbc:CompanyID>${esc(cui)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>
    <cac:PartyLegalEntity><cbc:RegistrationName>${esc(nume)}</cbc:RegistrationName></cac:PartyLegalEntity>
  </cac:Party></cac:Accounting${eticheta}Party>`;
}

export function genereazaEFacturaXml(f: FacturaExtrasa): string {
  const moneda = esc(f.moneda || 'RON');
  const id = f.serie ? `${f.serie} ${f.numar}` : f.numar;

  const subtotaluri = f.totaluriPerCota
    .map(
      (t) => `<cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${moneda}">${suma(t.baza)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${moneda}">${suma(t.tva)}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:ID>${t.cota === 0 ? 'Z' : 'S'}</cbc:ID><cbc:Percent>${t.cota}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>`,
    )
    .join('');

  const linii = f.linii
    .map(
      (l, i) => `<cac:InvoiceLine>
    <cbc:ID>${i + 1}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="H87">${l.cantitate}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${moneda}">${suma(l.valoare)}</cbc:LineExtensionAmount>
    <cac:Item><cbc:Name>${esc(l.descriere)}</cbc:Name>
      <cac:ClassifiedTaxCategory><cbc:ID>${l.cotaTVA === 0 ? 'Z' : 'S'}</cbc:ID><cbc:Percent>${l.cotaTVA}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="${moneda}">${suma(l.pretUnitar)}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>`,
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:efactura.mfinante.ro:CIUS-RO:1.0.1</cbc:CustomizationID>
  <cbc:ID>${esc(id)}</cbc:ID>
  <cbc:IssueDate>${esc(f.dataEmitere)}</cbc:IssueDate>
  ${f.dataScadenta ? `<cbc:DueDate>${esc(f.dataScadenta)}</cbc:DueDate>` : ''}
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${moneda}</cbc:DocumentCurrencyCode>
  ${parte('Supplier', f.furnizor.nume, f.furnizor.cui)}
  ${parte('Customer', f.client.nume, f.client.cui)}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${moneda}">${suma(f.totalTVA)}</cbc:TaxAmount>
    ${subtotaluri}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${moneda}">${suma(f.totalFaraTVA)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${moneda}">${suma(f.totalFaraTVA)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${moneda}">${suma(f.total)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${moneda}">${suma(f.total)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  ${linii}
</Invoice>`;
}
