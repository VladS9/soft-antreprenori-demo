import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { salveazaProdus } from '../../../lib/server/produse-stocate';
import { salveazaMiscare } from '../../../lib/server/miscari-stocate';
import { DELETE, GET, POST } from './route';

const bodyValid = { nume: 'Gresie 60x60', cod: 'GR-6060', pretUnitar: 35.05, cotaTVA: 21, pragAlerta: 10 };

function cerere(metoda: string, body: unknown): Request {
  return new Request('http://test/api/produse', {
    method: metoda,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-produse-test-'));
  process.env.CALE_PRODUSE = join(dosar, 'produse.json');
  process.env.CALE_MISCARI = join(dosar, 'miscari-stoc.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_PRODUSE;
  delete process.env.CALE_MISCARI;
});

describe('GET/POST /api/produse', () => {
  it('gol → listă goală; POST valid → 201 și persistat', async () => {
    expect(await (await GET()).json()).toEqual({ produse: [] });
    const raspuns = await POST(cerere('POST', bodyValid));
    expect(raspuns.status).toBe(201);
    expect((await (await GET()).json()).produse).toHaveLength(1);
  });

  it('numele se salvează fără spații de margine', async () => {
    const raspuns = await POST(cerere('POST', { ...bodyValid, nume: '  Adeziv  ' }));
    expect((await raspuns.json()).produs.nume).toBe('Adeziv');
  });

  it.each([
    ['nume gol', { ...bodyValid, nume: ' ' }],
    ['preț negativ', { ...bodyValid, pretUnitar: -1 }],
    ['cotă negativă', { ...bodyValid, cotaTVA: -1 }],
  ])('%s → 400', async (_n, body) => {
    expect((await POST(cerere('POST', body))).status).toBe(400);
  });

  it('nume duplicat → 409, rămâne un singur produs', async () => {
    await POST(cerere('POST', bodyValid));
    const raspuns = await POST(cerere('POST', bodyValid));
    expect(raspuns.status).toBe(409);
    expect((await raspuns.json()).eroare).toBe('Există deja un produs cu numele acesta.');
    expect((await (await GET()).json()).produse).toHaveLength(1);
  });

  it('contVanzare se salvează; absent sau gol → null', async () => {
    const cuCont = await (await POST(cerere('POST', { ...bodyValid, contVanzare: '704' }))).json();
    expect(cuCont.produs.contVanzare).toBe('704');
    const faraCont = await (await POST(cerere('POST', { ...bodyValid, nume: 'Alt produs' }))).json();
    expect(faraCont.produs.contVanzare).toBeNull();
    const gol = await (await POST(cerere('POST', { ...bodyValid, nume: 'Al treilea', contVanzare: '  ' }))).json();
    expect(gol.produs.contVanzare).toBeNull();
  });
});

describe('DELETE /api/produse', () => {
  it('produs fără mișcări → șters', async () => {
    const p = salveazaProdus({ ...bodyValid, contVanzare: null });
    expect((await DELETE(cerere('DELETE', { id: p.id }))).status).toBe(200);
    expect((await (await GET()).json()).produse).toEqual([]);
  });

  it('produs cu mișcări → 409, rămâne pe loc', async () => {
    const p = salveazaProdus({ ...bodyValid, contVanzare: null });
    salveazaMiscare({ produsId: p.id, tip: 'intrare', cantitate: 5, data: '2026-07-10', motiv: 'Recepție' });
    expect((await DELETE(cerere('DELETE', { id: p.id }))).status).toBe(409);
    expect((await (await GET()).json()).produse).toHaveLength(1);
  });

  it('id inexistent → 404; body invalid → 400', async () => {
    expect((await DELETE(cerere('DELETE', { id: 'nu-exista' }))).status).toBe(404);
    expect((await DELETE(cerere('DELETE', { gresit: 1 }))).status).toBe(400);
  });
});
