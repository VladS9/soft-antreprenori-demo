import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ProdusSchema, type Produs } from '../types';
import { citesteColectie, scrieColectie } from './stocare';

export class ProdusInexistent extends Error {}

const SchemaProduse = z.array(ProdusSchema);

function caleFisier(): string {
  return process.env.CALE_PRODUSE ?? 'date/produse.json';
}

export function citesteProduse(): Produs[] {
  return citesteColectie(caleFisier(), SchemaProduse);
}

export function salveazaProdus(p: Omit<Produs, 'id'>): Produs {
  const produse = citesteProduse(); // aruncă pe fișier corupt → nu suprascriem niciodată
  const nou: Produs = { ...p, id: randomUUID() };
  produse.push(nou);
  scrieColectie(caleFisier(), produse);
  return nou;
}

export function stergeProdus(id: string): void {
  const produse = citesteProduse();
  const index = produse.findIndex((p) => p.id === id);
  if (index === -1) throw new ProdusInexistent(`Nu există produs cu id-ul ${id}`);
  produse.splice(index, 1);
  scrieColectie(caleFisier(), produse);
}
