import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../../../lib/types';
import { salveazaFactura } from '../../../lib/server/facturi-stocate';
import { GET, PATCH } from './route';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '42',
  dataEmitere: '2026-07-09',
  dataScadenta: null,
  linii: [
    { descriere: 'Servicii', cantitate: 1, pretUnitar: 100, cotaTVA: 21, valoare: 100, tva: 21 },
  ],
  totaluriPerCota: [{ cota: 21, baza: 100, tva: 21 }],
  totalFaraTVA: 100,
  totalTVA: 21,
  total: 121,
  moneda: 'RON',
  incredereScazuta: [],
};

function cererePatch(body: unknown): Request {
  return new Request('http://test/api/facturi', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-facturi-test-'));
  cale = join(dosar, 'facturi.json');
  process.env.CALE_FACTURI = cale;
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
});

describe('GET /api/facturi', () => {
  it('fără facturi → listă goală', async () => {
    const raspuns = await GET();
    expect(raspuns.status).toBe(200);
    expect(await raspuns.json()).toEqual({ facturi: [] });
  });

  it('întoarce facturile salvate', async () => {
    const emisa = salveazaFactura(facturaTest);
    const body = await (await GET()).json();
    expect(body.facturi).toHaveLength(1);
    expect(body.facturi[0].id).toBe(emisa.id);
  });

  it('fișier corupt → 500 cu mesaj (nu listă goală care ar minți)', async () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    const raspuns = await GET();
    expect(raspuns.status).toBe(500);
    expect((await raspuns.json()).eroare).toBeTruthy();
  });
});

describe('PATCH /api/facturi', () => {
  it('marchează încasarea', async () => {
    const emisa = salveazaFactura(facturaTest);
    const raspuns = await PATCH(cererePatch({ id: emisa.id, dataIncasarii: '2026-07-15' }));
    expect(raspuns.status).toBe(200);
    expect((await raspuns.json()).factura.dataIncasarii).toBe('2026-07-15');
  });

  it('null anulează încasarea', async () => {
    const emisa = salveazaFactura(facturaTest);
    await PATCH(cererePatch({ id: emisa.id, dataIncasarii: '2026-07-15' }));
    const raspuns = await PATCH(cererePatch({ id: emisa.id, dataIncasarii: null }));
    expect((await raspuns.json()).factura.dataIncasarii).toBeNull();
  });

  it('id inexistent → 404', async () => {
    const raspuns = await PATCH(cererePatch({ id: 'nu-exista', dataIncasarii: '2026-07-15' }));
    expect(raspuns.status).toBe(404);
  });

  it('body invalid → 400', async () => {
    const raspuns = await PATCH(cererePatch({ gresit: true }));
    expect(raspuns.status).toBe(400);
  });

  it('dataIncasarii care nu e dată ISO → 400', async () => {
    const emisa = salveazaFactura(facturaTest);
    const raspuns = await PATCH(cererePatch({ id: emisa.id, dataIncasarii: '' }));
    expect(raspuns.status).toBe(400);
  });
});
