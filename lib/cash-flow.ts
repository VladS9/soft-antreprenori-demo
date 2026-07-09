import type { FacturaEmisa } from './types';

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

export function totaluri(facturi: FacturaEmisa[]): {
  emis: number;
  incasat: number;
  deIncasat: number;
} {
  const emis = rotunjit(facturi.reduce((s, f) => s + f.total, 0));
  const incasat = rotunjit(
    facturi.filter((f) => f.dataIncasarii).reduce((s, f) => s + f.total, 0),
  );
  return { emis, incasat, deIncasat: rotunjit(emis - incasat) };
}

export function peLuni(facturi: FacturaEmisa[]): { luna: string; emis: number; incasat: number }[] {
  const luni = new Map<string, { luna: string; emis: number; incasat: number }>();
  for (const f of facturi) {
    const luna = f.dataEmitere.slice(0, 7);
    const t = luni.get(luna) ?? { luna, emis: 0, incasat: 0 };
    t.emis = rotunjit(t.emis + f.total);
    if (f.dataIncasarii) t.incasat = rotunjit(t.incasat + f.total);
    luni.set(luna, t);
  }
  return Array.from(luni.values()).sort((a, b) => a.luna.localeCompare(b.luna));
}

export function esteRestanta(f: FacturaEmisa, azi: string): boolean {
  return !f.dataIncasarii && f.dataScadenta !== null && f.dataScadenta < azi;
}
