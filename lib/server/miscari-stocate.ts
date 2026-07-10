import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { MiscareStocSchema, type MiscareStoc } from '../types';
import { citesteColectie, scrieColectie } from './stocare';

const SchemaMiscari = z.array(MiscareStocSchema);

function caleFisier(): string {
  return process.env.CALE_MISCARI ?? 'date/miscari-stoc.json';
}

export function citesteMiscari(): MiscareStoc[] {
  return citesteColectie(caleFisier(), SchemaMiscari);
}

export function salveazaMiscare(m: Omit<MiscareStoc, 'id'>): MiscareStoc {
  const miscari = citesteMiscari(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const noua: MiscareStoc = { ...m, id: randomUUID() };
  miscari.push(noua);
  scrieColectie(caleFisier(), miscari);
  return noua;
}
