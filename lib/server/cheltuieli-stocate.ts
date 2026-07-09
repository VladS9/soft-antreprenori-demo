import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CheltuialaSchema, type Cheltuiala } from '../types';
import { citesteColectie, scrieColectie } from './stocare';

export class CheltuialaInexistenta extends Error {}

const SchemaCheltuieli = z.array(CheltuialaSchema);

function caleFisier(): string {
  return process.env.CALE_CHELTUIELI ?? 'date/cheltuieli.json';
}

export function citesteCheltuieli(): Cheltuiala[] {
  return citesteColectie(caleFisier(), SchemaCheltuieli);
}

export function salveazaCheltuiala(c: Omit<Cheltuiala, 'id'>): Cheltuiala {
  const cheltuieli = citesteCheltuieli(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const noua: Cheltuiala = { ...c, id: randomUUID() };
  cheltuieli.push(noua);
  scrieColectie(caleFisier(), cheltuieli);
  return noua;
}

export function stergeCheltuiala(id: string): void {
  const cheltuieli = citesteCheltuieli();
  const index = cheltuieli.findIndex((c) => c.id === id);
  if (index === -1) throw new CheltuialaInexistenta(`Nu există cheltuială cu id-ul ${id}`);
  cheltuieli.splice(index, 1);
  scrieColectie(caleFisier(), cheltuieli);
}
