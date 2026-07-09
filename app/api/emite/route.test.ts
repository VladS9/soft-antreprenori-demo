import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { POST } from './route';

const factura = {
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

function cerere(body: unknown): Request {
  return new Request('http://test/api/emite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'emite-test-'));
  cale = join(dosar, 'facturi.json');
  process.env.CALE_FACTURI = cale;
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
});

describe('POST /api/emite', () => {
  it('întoarce XML e-Factura descărcabil', async () => {
    const raspuns = await POST(cerere({ factura }));
    expect(raspuns.status).toBe(200);
    expect(raspuns.headers.get('Content-Type')).toContain('xml');
    const xml = await raspuns.text();
    expect(xml).toContain('CIUS-RO');
    expect(xml).toContain('FIRMA MEA SRL');
  });

  it('factură invalidă → 400', async () => {
    const raspuns = await POST(cerere({ factura: { gresit: true } }));
    expect(raspuns.status).toBe(400);
  });

  it('salvează factura la emitere', async () => {
    await POST(cerere({ factura }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate).toHaveLength(1);
    expect(salvate[0].numar).toBe('42');
    expect(salvate[0].dataIncasarii).toBeNull();
    expect(salvate[0].id).toBeTruthy();
  });

  it('salvare eșuată (fișier corupt) → 500 și fără XML', async () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    const raspuns = await POST(cerere({ factura }));
    expect(raspuns.status).toBe(500);
    expect(raspuns.headers.get('Content-Type')).not.toContain('xml');
  });

  it('cu proiect → proiectul salvat pe factură', async () => {
    await POST(cerere({ factura, proiect: 'Amenajare Popescu' }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].proiect).toBe('Amenajare Popescu');
  });

  it('fără proiect sau cu string gol → proiect null', async () => {
    await POST(cerere({ factura }));
    await POST(cerere({ factura, proiect: '  ' }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].proiect).toBeNull();
    expect(salvate[1].proiect).toBeNull();
  });
});
