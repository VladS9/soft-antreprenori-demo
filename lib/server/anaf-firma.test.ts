import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cautaFirmaAnaf } from './anaf-firma';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const FIRMA = {
  date_generale: {
    cui: 14399840,
    denumire: 'DANTE INTERNATIONAL SA',
    adresa: 'BUCUREŞTI, STR. EXEMPLU 1',
    nrRegCom: 'J40/372/2002',
  },
  inregistrare_scop_Tva: { scpTVA: true },
  stare_inactiv: { statusInactivi: false },
};

describe('cautaFirmaAnaf', () => {
  it('întoarce datele firmei pentru autocomplete', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ found: [FIRMA], notFound: [] }),
    });
    const firma = await cautaFirmaAnaf('RO14399840');
    expect(firma).toEqual({
      nume: 'DANTE INTERNATIONAL SA',
      cui: 'RO14399840',
      adresa: 'BUCUREŞTI, STR. EXEMPLU 1',
      nrRegCom: 'J40/372/2002',
      platitorTVA: true,
      inactiv: false,
    });
  });

  it('CUI negăsit (ANAF răspunde 404 cu JSON) → null', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ found: [], notFound: [999999002] }),
    });
    expect(await cautaFirmaAnaf('999999002')).toBeNull();
  });

  it('neplătitor de TVA → cui fără prefix RO', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        found: [{ ...FIRMA, inregistrare_scop_Tva: { scpTVA: false } }],
        notFound: [],
      }),
    });
    const firma = await cautaFirmaAnaf('14399840');
    expect(firma?.platitorTVA).toBe(false);
    expect(firma?.cui).toBe('14399840');
  });

  it('ANAF indisponibil → null, fără excepție', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('timeout'));
    expect(await cautaFirmaAnaf('RO14399840')).toBeNull();
  });
});
