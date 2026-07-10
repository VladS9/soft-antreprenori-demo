import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { salveazaProdus } from '../../../lib/server/produse-stocate';
import { GET, POST } from './route';

function cerere(body: unknown): Request {
  return new Request('http://test/api/miscari-stoc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let dosar: string;
let produsId: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-miscari-test-'));
  process.env.CALE_PRODUSE = join(dosar, 'produse.json');
  process.env.CALE_MISCARI = join(dosar, 'miscari-stoc.json');
  produsId = salveazaProdus({ nume: 'Gresie', cod: null, pretUnitar: 35, cotaTVA: 21, pragAlerta: null, contVanzare: null }).id;
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_PRODUSE;
  delete process.env.CALE_MISCARI;
});

const bodyValid = () => ({ produsId, tip: 'intrare', cantitate: 20, data: '2026-07-10', motiv: 'Recepție marfă' });

describe('POST /api/miscari-stoc', () => {
  it('mișcare validă → 201 și persistată', async () => {
    const raspuns = await POST(cerere(bodyValid()));
    expect(raspuns.status).toBe(201);
    expect((await (await GET()).json()).miscari).toHaveLength(1);
  });

  it.each([
    ['cantitate zero', { cantitate: 0 }],
    ['cantitate negativă', { cantitate: -5 }],
    ['dată invalidă', { data: '2026-13-99' }],
    ['tip necunoscut', { tip: 'transfer' }],
    ['motiv gol', { motiv: ' ' }],
  ])('%s → 400', async (_n, schimbare) => {
    expect((await POST(cerere({ ...bodyValid(), ...schimbare }))).status).toBe(400);
  });

  it('produs inexistent → 404, nimic scris', async () => {
    expect((await POST(cerere({ ...bodyValid(), produsId: 'nu-exista' }))).status).toBe(404);
    expect((await (await GET()).json()).miscari).toEqual([]);
  });
});
