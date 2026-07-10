import type { MiscareStoc, Produs } from './types';

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

export function stocuriCurente(miscari: MiscareStoc[]): Map<string, number> {
  const stocuri = new Map<string, number>();
  for (const m of miscari) {
    const semn = m.tip === 'intrare' ? 1 : -1;
    stocuri.set(m.produsId, rotunjit((stocuri.get(m.produsId) ?? 0) + semn * m.cantitate));
  }
  return stocuri;
}

export function stareStoc(produs: Produs, stoc: number): 'ok' | 'sub_prag' | 'negativ' {
  if (stoc < 0) return 'negativ';
  if (produs.pragAlerta !== null && stoc <= produs.pragAlerta) return 'sub_prag';
  return 'ok';
}
