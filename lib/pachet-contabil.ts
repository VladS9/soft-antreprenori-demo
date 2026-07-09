import type { Cheltuiala, FacturaEmisa } from './types';

function rotunjit(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface RandRegistru {
  data: string; // YYYY-MM-DD
  tip: 'incasare' | 'plata';
  document: string;
  partener: string;
  suma: number;
}

export interface MiscariLuna {
  emiseInLuna: FacturaEmisa[];
  randuriRegistru: RandRegistru[];
  totalIncasari: number;
  totalPlati: number;
}

export function miscariLuna(
  facturi: FacturaEmisa[],
  cheltuieli: Cheltuiala[],
  luna: string,
): MiscariLuna {
  const emiseInLuna = facturi.filter((f) => f.dataEmitere.startsWith(luna));

  const incasari: RandRegistru[] = facturi
    .filter((f) => f.dataIncasarii?.startsWith(luna))
    .map((f) => ({
      data: f.dataIncasarii as string,
      tip: 'incasare' as const,
      document: `Factura ${f.serie ? `${f.serie}-` : ''}${f.numar}`,
      partener: f.client.nume,
      suma: f.total, // banii intrați efectiv — cu TVA
    }));

  const plati: RandRegistru[] = cheltuieli
    .filter((c) => c.data.startsWith(luna))
    .map((c) => ({
      data: c.data,
      tip: 'plata' as const,
      document: c.descriere,
      partener: c.furnizor ?? '—',
      suma: c.suma,
    }));

  const randuriRegistru = [...incasari, ...plati].sort((a, b) => {
    if (a.data !== b.data) return a.data < b.data ? -1 : 1;
    if (a.tip === b.tip) return 0;
    return a.tip === 'incasare' ? -1 : 1;
  });

  return {
    emiseInLuna,
    randuriRegistru,
    totalIncasari: rotunjit(incasari.reduce((s, r) => s + r.suma, 0)),
    totalPlati: rotunjit(plati.reduce((s, r) => s + r.suma, 0)),
  };
}
