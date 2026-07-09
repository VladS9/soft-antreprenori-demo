import { esteCuiValid } from './cui';
import { verificaAnomaliiTva } from './anomalii';
import type { FacturaExtrasa, EroareValidare } from '../types';

// include cotele istorice (24% până în 2015, 20% în 2016) — potrivirea
// cotei cu perioada facturii o verifică separat verificaAnomaliiTva
const COTE_TVA = new Set([24, 21, 20, 19, 11, 9, 5, 0]);
const TOLERANTA = 0.01;

function difera(a: number, b: number): boolean {
  return Math.abs(a - b) > TOLERANTA + 1e-9;
}

interface AgregatCota {
  cota: number;
  baza: number;
  tva: number;
}

export function agregaPerCota(linii: FacturaExtrasa['linii']): AgregatCota[] {
  const map = new Map<number, AgregatCota>();
  for (const l of linii) {
    const existent = map.get(l.cotaTVA);
    if (existent) {
      existent.baza += l.valoare;
      existent.tva += l.tva;
    } else {
      map.set(l.cotaTVA, { cota: l.cotaTVA, baza: l.valoare, tva: l.tva });
    }
  }
  return Array.from(map.values());
}

export function valideazaFactura(f: FacturaExtrasa): EroareValidare[] {
  const erori: EroareValidare[] = [];

  if (!esteCuiValid(f.furnizor.cui)) {
    erori.push({ camp: 'furnizor.cui', mesaj: 'CUI furnizor invalid (cifra de control nu corespunde)', nivel: 'rosu' });
  }
  if (!esteCuiValid(f.client.cui)) {
    erori.push({ camp: 'client.cui', mesaj: 'CUI client invalid (cifra de control nu corespunde)', nivel: 'rosu' });
  }

  f.linii.forEach((linie, i) => {
    if (!COTE_TVA.has(linie.cotaTVA)) {
      erori.push({
        camp: `linii[${i}].cotaTVA`,
        mesaj: `Cotă TVA neobișnuită: ${linie.cotaTVA}% (cote românești: 21, 11 actuale; 19, 9, 5, 20, 24 istorice; 0)`,
        nivel: 'rosu',
      });
    }
  });

  const sumaValori = f.linii.reduce((s, l) => s + l.valoare, 0);
  const sumaTva = f.linii.reduce((s, l) => s + l.tva, 0);

  if (difera(sumaValori, f.totalFaraTVA)) {
    erori.push({
      camp: 'totalFaraTVA',
      mesaj: `Suma liniilor (${sumaValori.toFixed(2)}) nu corespunde cu totalul fără TVA (${f.totalFaraTVA.toFixed(2)})`,
      nivel: 'rosu',
    });
  }
  if (difera(sumaTva, f.totalTVA)) {
    erori.push({
      camp: 'totalTVA',
      mesaj: `Suma TVA pe linii (${sumaTva.toFixed(2)}) nu corespunde cu totalul TVA (${f.totalTVA.toFixed(2)})`,
      nivel: 'rosu',
    });
  }
  if (difera(f.totalFaraTVA + f.totalTVA, f.total)) {
    erori.push({
      camp: 'total',
      mesaj: `Bază + TVA (${(f.totalFaraTVA + f.totalTVA).toFixed(2)}) nu corespunde cu totalul (${f.total.toFixed(2)})`,
      nivel: 'rosu',
    });
  }

  const agregat = agregaPerCota(f.linii);
  f.totaluriPerCota.forEach((t, i) => {
    const gasit = agregat.find(
      (a) => a.cota === t.cota && !difera(a.baza, t.baza) && !difera(a.tva, t.tva),
    );
    if (!gasit) {
      erori.push({
        camp: `totaluriPerCota[${i}]`,
        mesaj: `Totalul pe cota ${t.cota}% (bază ${t.baza.toFixed(2)}, TVA ${t.tva.toFixed(2)}) nu corespunde cu liniile facturii`,
        nivel: 'rosu',
      });
    }
  });
  agregat.forEach((a) => {
    const gasit = f.totaluriPerCota.some((t) => t.cota === a.cota);
    if (!gasit) {
      erori.push({
        camp: `totaluriPerCota`,
        mesaj: `Liniile facturii conțin cota ${a.cota}% (bază ${a.baza.toFixed(2)}, TVA ${a.tva.toFixed(2)}) care lipsește din totaluriPerCota`,
        nivel: 'rosu',
      });
    }
  });

  const data = new Date(f.dataEmitere);
  const azi = new Date();
  azi.setHours(23, 59, 59, 999);
  if (Number.isNaN(data.getTime()) || data > azi) {
    erori.push({ camp: 'dataEmitere', mesaj: 'Data emiterii este invalidă sau în viitor', nivel: 'rosu' });
  }

  for (const camp of f.incredereScazuta) {
    erori.push({ camp, mesaj: 'Câmp citit cu încredere scăzută. Verifică manual.', nivel: 'galben' });
  }

  erori.push(...verificaAnomaliiTva(f));

  return erori;
}
