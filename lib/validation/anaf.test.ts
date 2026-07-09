import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { verificaFurnizorAnaf } from './anaf';

function raspunsAnaf(found: unknown[], notFound: unknown[] = []) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ cod: 200, found, notFound }),
  };
}

const FIRMA_OK = {
  date_generale: { cui: 14399840, denumire: 'FIRMA REALA SRL' },
  inregistrare_scop_Tva: { scpTVA: true },
  stare_inactiv: { statusInactivi: false },
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('verificaFurnizorAnaf', () => {
  it('firmă activă, plătitoare de TVA → nimic', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(raspunsAnaf([FIRMA_OK]));
    expect(await verificaFurnizorAnaf('RO14399840', '2026-06-15', 21)).toEqual([]);
  });

  it('CUI negăsit la ANAF (răspunde cu HTTP 404 + JSON) → roșu pe furnizor.cui', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ found: [], notFound: [14399840] }),
    });
    const erori = await verificaFurnizorAnaf('RO14399840', '2026-06-15', 21);
    expect(erori).toHaveLength(1);
    expect(erori[0]).toMatchObject({ camp: 'furnizor.cui', nivel: 'rosu' });
    expect(erori[0].mesaj).toContain('ANAF');
  });

  it('firmă inactivă fiscal → roșu', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      raspunsAnaf([{ ...FIRMA_OK, stare_inactiv: { statusInactivi: true } }]),
    );
    const erori = await verificaFurnizorAnaf('RO14399840', '2026-06-15', 21);
    expect(erori.some((e) => e.nivel === 'rosu' && /inactiv/i.test(e.mesaj))).toBe(true);
  });

  it('neplătitor de TVA dar factura are TVA → roșu', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      raspunsAnaf([{ ...FIRMA_OK, inregistrare_scop_Tva: { scpTVA: false } }]),
    );
    const erori = await verificaFurnizorAnaf('RO14399840', '2026-06-15', 21);
    expect(erori.some((e) => e.nivel === 'rosu' && /TVA/.test(e.mesaj))).toBe(true);
  });

  it('neplătitor de TVA și factură fără TVA → nimic', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      raspunsAnaf([{ ...FIRMA_OK, inregistrare_scop_Tva: { scpTVA: false } }]),
    );
    expect(await verificaFurnizorAnaf('RO14399840', '2026-06-15', 0)).toEqual([]);
  });

  it('ANAF indisponibil → listă goală, fără excepție', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('timeout'));
    expect(await verificaFurnizorAnaf('RO14399840', '2026-06-15', 21)).toEqual([]);
  });

  it('CUI fără cifre → listă goală, fără apel la ANAF', async () => {
    expect(await verificaFurnizorAnaf('N/A', '2026-06-15', 21)).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
