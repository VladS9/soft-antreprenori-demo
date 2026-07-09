/**
 * Caută datele unei firme în registrul public ANAF, pentru autocomplete la
 * emiterea facturii: introduci CUI-ul clientului, numele/adresa/statutul de
 * plătitor TVA se completează singure. Același serviciu gratuit folosit și
 * de verificarea de conformitate; ANAF răspunde 404 cu JSON la CUI negăsit.
 */

const URL_ANAF = 'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
const TIMEOUT_MS = 5000;

export interface FirmaAnaf {
  nume: string;
  cui: string;
  adresa: string;
  nrRegCom: string;
  platitorTVA: boolean;
  inactiv: boolean;
}

interface RaspunsAnaf {
  found?: {
    date_generale?: { denumire?: string; adresa?: string; nrRegCom?: string };
    inregistrare_scop_Tva?: { scpTVA?: boolean };
    stare_inactiv?: { statusInactivi?: boolean };
  }[];
}

export async function cautaFirmaAnaf(cui: string): Promise<FirmaAnaf | null> {
  const cifre = cui.replace(/\D/g, '');
  if (!cifre) return null;

  let body: RaspunsAnaf;
  try {
    const raspuns = await fetch(URL_ANAF, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ cui: Number(cifre), data: new Date().toISOString().slice(0, 10) }]),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!raspuns.ok && raspuns.status !== 404) return null;
    body = await raspuns.json();
  } catch {
    return null;
  }

  const firma = body.found?.[0];
  if (!firma) return null;

  return {
    nume: firma.date_generale?.denumire ?? '',
    cui,
    adresa: firma.date_generale?.adresa ?? '',
    nrRegCom: firma.date_generale?.nrRegCom ?? '',
    platitorTVA: firma.inregistrare_scop_Tva?.scpTVA === true,
    inactiv: firma.stare_inactiv?.statusInactivi === true,
  };
}
