import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function dosar(): string {
  return process.env.DOSAR_FACTURI_PRIMITE ?? 'date/facturi-primite';
}

function cale(idCheltuiala: string): string {
  return join(dosar(), `${idCheltuiala}.xml`);
}

export function salveazaXmlPrimit(idCheltuiala: string, xml: string): void {
  mkdirSync(dosar(), { recursive: true });
  const temp = `${cale(idCheltuiala)}.tmp`;
  writeFileSync(temp, xml, 'utf-8');
  renameSync(temp, cale(idCheltuiala));
}

export function citesteXmlPrimit(idCheltuiala: string): string | null {
  const c = cale(idCheltuiala);
  return existsSync(c) ? readFileSync(c, 'utf-8') : null;
}

export function stergeXmlPrimit(idCheltuiala: string): void {
  rmSync(cale(idCheltuiala), { force: true });
}
