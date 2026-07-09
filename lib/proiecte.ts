import type { Cheltuiala, FacturaEmisa } from './types';

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ProfitProiect {
  proiect: string;
  venituri: number;
  cheltuieli: number;
  profit: number;
  marja: number | null;
}

export function peProiecte(facturi: FacturaEmisa[], cheltuieli: Cheltuiala[]): ProfitProiect[] {
  const proiecte = new Map<string, { venituri: number; cheltuieli: number }>();
  for (const f of facturi) {
    if (!f.proiect) continue;
    const t = proiecte.get(f.proiect) ?? { venituri: 0, cheltuieli: 0 };
    t.venituri = rotunjit(t.venituri + f.totalFaraTVA);
    proiecte.set(f.proiect, t);
  }
  for (const c of cheltuieli) {
    const t = proiecte.get(c.proiect) ?? { venituri: 0, cheltuieli: 0 };
    t.cheltuieli = rotunjit(t.cheltuieli + c.suma);
    proiecte.set(c.proiect, t);
  }
  return Array.from(proiecte.entries())
    .map(([proiect, t]) => {
      const profit = rotunjit(t.venituri - t.cheltuieli);
      return {
        proiect,
        venituri: t.venituri,
        cheltuieli: t.cheltuieli,
        profit,
        // marja în procente, 1 zecimală; null când nu există venit (nu împărțim la 0)
        marja: t.venituri === 0 ? null : Math.round((profit / t.venituri) * 1000) / 10,
      };
    })
    .sort((a, b) => a.proiect.localeCompare(b.proiect, 'ro'));
}
