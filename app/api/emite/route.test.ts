import { describe, it, expect } from 'vitest';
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
});
