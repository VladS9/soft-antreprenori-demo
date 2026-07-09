import type { FacturaExtrasa, EroareValidare } from '../types';

/**
 * Verificări de conformitate peste validarea aritmetică de bază:
 * duplicate în lotul curent și anomalii de cotă TVA (cota nepotrivită cu
 * perioada, TVA-ul liniei care nu corespunde cu valoare × cotă).
 */

export interface FacturaInLot {
  id: string;
  nume: string;
  factura: FacturaExtrasa;
}

function cheieFactura(f: FacturaExtrasa): string {
  const cui = f.furnizor.cui.replace(/\D/g, '');
  const serie = (f.serie ?? '').trim().toUpperCase();
  const numar = f.numar.trim().toUpperCase().replace(/^0+(?=\d)/, '');
  return `${cui}|${serie}|${numar}`;
}

export function gasesteDuplicate(lot: FacturaInLot[]): Map<string, EroareValidare[]> {
  const perCheie = new Map<string, FacturaInLot[]>();
  for (const item of lot) {
    const cheie = cheieFactura(item.factura);
    perCheie.set(cheie, [...(perCheie.get(cheie) ?? []), item]);
  }

  const rezultat = new Map<string, EroareValidare[]>();
  for (const grup of perCheie.values()) {
    if (grup.length < 2) continue;
    for (const item of grup) {
      const celelalte = grup.filter((x) => x.id !== item.id).map((x) => x.nume);
      rezultat.set(item.id, [
        {
          camp: 'numar',
          mesaj: `Posibil duplicat: același furnizor și număr de factură ca ${celelalte.join(', ')}`,
          nivel: 'rosu',
        },
      ]);
    }
  }
  return rezultat;
}

/** Cotele legale pe perioade — cota standard s-a schimbat în august 2025 (19→21, 9/5→11). */
const PERIOADE: { deLa: string; panaLa: string; cote: Set<number> }[] = [
  { deLa: '2025-08-01', panaLa: '9999-12-31', cote: new Set([21, 11, 0]) },
  { deLa: '2017-01-01', panaLa: '2025-07-31', cote: new Set([19, 9, 5, 0]) },
  { deLa: '2016-01-01', panaLa: '2016-12-31', cote: new Set([20, 9, 5, 0]) },
  { deLa: '2010-07-01', panaLa: '2015-12-31', cote: new Set([24, 9, 5, 0]) },
];

const TOLERANTA_TVA = 0.02;

export function verificaAnomaliiTva(f: FacturaExtrasa): EroareValidare[] {
  const erori: EroareValidare[] = [];
  const perioada = PERIOADE.find((p) => f.dataEmitere >= p.deLa && f.dataEmitere <= p.panaLa);

  f.linii.forEach((linie, i) => {
    if (perioada && !perioada.cote.has(linie.cotaTVA)) {
      erori.push({
        camp: `linii[${i}].cotaTVA`,
        mesaj: `Cota ${linie.cotaTVA}% nu era în vigoare la ${f.dataEmitere}. Verifică data sau cota.`,
        nivel: 'galben',
      });
    }

    const tvaAsteptat = (linie.valoare * linie.cotaTVA) / 100;
    if (Math.abs(tvaAsteptat - linie.tva) > TOLERANTA_TVA) {
      erori.push({
        camp: `linii[${i}].tva`,
        mesaj: `TVA-ul liniei (${linie.tva.toFixed(2)}) nu corespunde cu ${linie.valoare.toFixed(2)} × ${linie.cotaTVA}% = ${tvaAsteptat.toFixed(2)}`,
        nivel: 'galben',
      });
    }
  });

  return erori;
}
