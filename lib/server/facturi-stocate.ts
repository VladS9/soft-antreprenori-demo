import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { FacturaEmisaSchema, type FacturaEmisa, type FacturaExtrasa } from '../types';
import { citesteColectie, scrieColectie } from './stocare';

export class FacturaInexistenta extends Error {}

const SchemaFacturi = z.array(FacturaEmisaSchema);

function caleFisier(): string {
  return process.env.CALE_FACTURI ?? 'date/facturi.json';
}

export function citesteFacturi(): FacturaEmisa[] {
  return citesteColectie(caleFisier(), SchemaFacturi);
}

export function salveazaFactura(f: FacturaExtrasa, proiect: string | null = null): FacturaEmisa {
  const facturi = citesteFacturi(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const emisa: FacturaEmisa = { ...f, id: randomUUID(), dataIncasarii: null, proiect };
  facturi.push(emisa);
  scrieColectie(caleFisier(), facturi);
  return emisa;
}

export function marcheazaIncasata(id: string, dataIncasarii: string | null): FacturaEmisa {
  const facturi = citesteFacturi();
  const factura = facturi.find((f) => f.id === id);
  if (!factura) throw new FacturaInexistenta(`Nu există factură cu id-ul ${id}`);
  factura.dataIncasarii = dataIncasarii;
  scrieColectie(caleFisier(), facturi);
  return factura;
}
