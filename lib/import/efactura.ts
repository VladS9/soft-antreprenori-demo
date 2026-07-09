import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { FacturaExtrasa, LinieFactura } from '../types';

/**
 * Parsează un XML e-Factura (UBL 2.1 / CIUS-RO, descărcat din SPV) în structura
 * internă `FacturaExtrasa`. Nu folosește AI — datele sunt deja structurate.
 */

function caArray<T>(x: T | T[] | undefined): T[] {
  if (x === undefined) return [];
  return Array.isArray(x) ? x : [x];
}

// valorile numerice pot veni ca `{"#text": "1000.00", "@_currencyID": "RON"}` sau direct
function numar(x: unknown): number {
  const brut = typeof x === 'object' && x !== null && '#text' in x ? (x as Record<string, unknown>)['#text'] : x;
  const n = Number(brut);
  if (Number.isNaN(n)) throw new Error(`Valoare numerică invalidă în XML: ${String(brut)}`);
  return n;
}

function text(x: unknown): string {
  const brut = typeof x === 'object' && x !== null && '#text' in x ? (x as Record<string, unknown>)['#text'] : x;
  return String(brut ?? '');
}

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function extrageParte(party: any): { nume: string; cui: string } {
  const p = party?.Party;
  const nume = text(p?.PartyLegalEntity?.RegistrationName ?? p?.PartyName?.Name);
  const cui = text(
    caArray(p?.PartyTaxScheme)[0]?.CompanyID ?? p?.PartyLegalEntity?.CompanyID,
  );
  return { nume, cui };
}

export function parseazaEFactura(xml: string): FacturaExtrasa {
  if (XMLValidator.validate(xml) !== true) {
    throw new Error('Fișierul XML este invalid sintactic');
  }
  const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true });
  const doc = parser.parse(xml);
  const inv = doc?.Invoice;
  if (!inv || inv.ID === undefined) {
    throw new Error('Fișierul nu pare a fi o e-Factură UBL (lipsește elementul Invoice)');
  }

  const linii: LinieFactura[] = caArray(inv.InvoiceLine).map((l: any): LinieFactura => {
    const valoare = numar(l.LineExtensionAmount);
    const cotaTVA = numar(l.Item?.ClassifiedTaxCategory?.Percent ?? 0);
    return {
      descriere: text(l.Item?.Name),
      cantitate: numar(l.InvoicedQuantity),
      pretUnitar: numar(l.Price?.PriceAmount),
      cotaTVA,
      valoare,
      tva: rotunjit((valoare * cotaTVA) / 100),
    };
  });

  const taxTotal = caArray(inv.TaxTotal)[0];
  const totaluriPerCota = caArray(taxTotal?.TaxSubtotal).map((s: any) => ({
    cota: numar(s.TaxCategory?.Percent ?? 0),
    baza: numar(s.TaxableAmount),
    tva: numar(s.TaxAmount),
  }));

  const totaluri = inv.LegalMonetaryTotal;
  const totalTVA = taxTotal?.TaxAmount !== undefined ? numar(taxTotal.TaxAmount) : 0;
  const total =
    totaluri?.TaxInclusiveAmount !== undefined
      ? numar(totaluri.TaxInclusiveAmount)
      : numar(totaluri?.PayableAmount);

  return {
    furnizor: extrageParte(inv.AccountingSupplierParty),
    client: extrageParte(inv.AccountingCustomerParty),
    serie: null,
    numar: text(inv.ID),
    dataEmitere: text(inv.IssueDate),
    dataScadenta: inv.DueDate !== undefined ? text(inv.DueDate) : null,
    linii,
    totaluriPerCota,
    totalFaraTVA: numar(totaluri?.TaxExclusiveAmount),
    totalTVA,
    total,
    moneda: text(inv.DocumentCurrencyCode ?? 'RON'),
    incredereScazuta: [],
  };
}
