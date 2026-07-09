import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { FacturaEmisaSchema, type FacturaEmisa, type FacturaExtrasa } from '../types';

export class FacturaInexistenta extends Error {}

function caleFisier(): string {
  return process.env.CALE_FACTURI ?? 'date/facturi.json';
}

export function citesteFacturi(): FacturaEmisa[] {
  const cale = caleFisier();
  if (!existsSync(cale)) return [];
  let parsat: unknown;
  try {
    parsat = JSON.parse(readFileSync(cale, 'utf-8'));
  } catch {
    throw new Error(`Fișierul de facturi (${cale}) e corupt (JSON invalid). Nu îl suprascriu — verifică-l manual.`);
  }
  const rezultat = z.array(FacturaEmisaSchema).safeParse(parsat);
  if (!rezultat.success) {
    throw new Error(`Fișierul de facturi (${cale}) are structură neașteptată. Nu îl suprascriu — verifică-l manual.`);
  }
  return rezultat.data;
}

// Scriere atomică: temp + rename, ca o cădere la mijloc să nu lase fișierul pe jumătate scris.
function scrieFacturi(facturi: FacturaEmisa[]): void {
  const cale = caleFisier();
  mkdirSync(dirname(cale), { recursive: true });
  const temp = `${cale}.tmp`;
  writeFileSync(temp, JSON.stringify(facturi, null, 2), 'utf-8');
  renameSync(temp, cale);
}

export function salveazaFactura(f: FacturaExtrasa): FacturaEmisa {
  const facturi = citesteFacturi(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const emisa: FacturaEmisa = { ...f, id: randomUUID(), dataIncasarii: null };
  facturi.push(emisa);
  scrieFacturi(facturi);
  return emisa;
}

export function marcheazaIncasata(id: string, dataIncasarii: string | null): FacturaEmisa {
  const facturi = citesteFacturi();
  const factura = facturi.find((f) => f.id === id);
  if (!factura) throw new FacturaInexistenta(`Nu există factură cu id-ul ${id}`);
  factura.dataIncasarii = dataIncasarii;
  scrieFacturi(facturi);
  return factura;
}
