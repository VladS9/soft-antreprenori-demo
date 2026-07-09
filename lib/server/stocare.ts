import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ZodType } from 'zod';

export function citesteColectie<T>(cale: string, schema: ZodType<T[]>): T[] {
  if (!existsSync(cale)) return [];
  let parsat: unknown;
  try {
    parsat = JSON.parse(readFileSync(cale, 'utf-8'));
  } catch {
    throw new Error(`Fișierul (${cale}) e corupt (JSON invalid). Nu îl suprascriu — verifică-l manual.`);
  }
  const rezultat = schema.safeParse(parsat);
  if (!rezultat.success) {
    throw new Error(`Fișierul (${cale}) are structură neașteptată. Nu îl suprascriu — verifică-l manual.`);
  }
  return rezultat.data;
}

// Scriere atomică: temp + rename, ca o cădere la mijloc să nu lase fișierul pe jumătate scris.
export function scrieColectie(cale: string, elemente: unknown[]): void {
  mkdirSync(dirname(cale), { recursive: true });
  const temp = `${cale}.tmp`;
  writeFileSync(temp, JSON.stringify(elemente, null, 2), 'utf-8');
  renameSync(temp, cale);
}
