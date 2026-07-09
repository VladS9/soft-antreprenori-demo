import type { EroareValidare } from '../types';

/**
 * Verifică furnizorul în registrul public ANAF (serviciul gratuit de TVA).
 * Semnalele: CUI inexistent, firmă declarată inactivă fiscal, neplătitor de
 * TVA care totuși facturează cu TVA. Dacă ANAF nu răspunde, nu blocăm fluxul:
 * întoarcem listă goală și factura trece doar prin validările locale.
 */

// endpoint-ul curent (v9, din februarie 2025) — cel vechi PlatitorTvaWs dă 404
const URL_ANAF = 'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
const TIMEOUT_MS = 5000;

interface FirmaAnaf {
  date_generale?: { cui?: number; denumire?: string };
  inregistrare_scop_Tva?: { scpTVA?: boolean };
  stare_inactiv?: { statusInactivi?: boolean };
}

export async function verificaFurnizorAnaf(
  cui: string,
  dataEmitere: string,
  totalTVA: number,
): Promise<EroareValidare[]> {
  const cifre = cui.replace(/\D/g, '');
  if (!cifre) return [];

  // ANAF cere o dată de interogare validă, nu în viitor
  const azi = new Date().toISOString().slice(0, 10);
  const data = /^\d{4}-\d{2}-\d{2}$/.test(dataEmitere) && dataEmitere <= azi ? dataEmitere : azi;

  let body: { found?: FirmaAnaf[]; notFound?: unknown[] };
  try {
    const raspuns = await fetch(URL_ANAF, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ cui: Number(cifre), data }]),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // ANAF răspunde cu 404 (dar JSON valid) când CUI-ul nu există în registru
    if (!raspuns.ok && raspuns.status !== 404) return [];
    body = await raspuns.json();
  } catch {
    return [];
  }

  const erori: EroareValidare[] = [];
  const firma = body.found?.[0];

  if (!firma) {
    erori.push({
      camp: 'furnizor.cui',
      mesaj: `ANAF: CUI-ul ${cifre} nu există în registrul contribuabililor. Verifică dacă e citit corect.`,
      nivel: 'rosu',
    });
    return erori;
  }

  const denumire = firma.date_generale?.denumire ?? 'firma';

  if (firma.stare_inactiv?.statusInactivi === true) {
    erori.push({
      camp: 'furnizor.cui',
      mesaj: `ANAF: ${denumire} este declarată inactivă fiscal. Facturile de la firme inactive nu dau drept de deducere.`,
      nivel: 'rosu',
    });
  }

  if (firma.inregistrare_scop_Tva?.scpTVA === false && totalTVA > 0) {
    erori.push({
      camp: 'totalTVA',
      mesaj: `ANAF: ${denumire} nu este înregistrată ca plătitor de TVA, dar factura conține TVA (${totalTVA.toFixed(2)}).`,
      nivel: 'rosu',
    });
  }

  return erori;
}
