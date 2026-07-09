import { describe, expect, it } from 'vitest';
import type { FacturaExtrasa } from '../../../../lib/types';
import { genereazaEFacturaXml } from '../../../../lib/export/efactura-xml';
import { POST } from './route';

const facturaPrimita: FacturaExtrasa = {
  furnizor: { nume: 'DEDEMAN SRL', cui: 'RO14399840' },
  client: { nume: 'FIRMA MEA SRL', cui: 'RO18547290' },
  serie: 'DED',
  numar: '778',
  dataEmitere: '2026-07-01',
  dataScadenta: null,
  linii: [
    { descriere: 'Gresie', cantitate: 10, pretUnitar: 35.05, cotaTVA: 21, valoare: 350.5, tva: 73.61 },
  ],
  totaluriPerCota: [{ cota: 21, baza: 350.5, tva: 73.61 }],
  totalFaraTVA: 350.5,
  totalTVA: 73.61,
  total: 424.11,
  moneda: 'RON',
  incredereScazuta: [],
};

function cerereXml(corp: string): Request {
  return new Request('http://test/api/cheltuieli/parseaza', {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml' },
    body: corp,
  });
}

describe('POST /api/cheltuieli/parseaza', () => {
  it('rotund: XML-ul generat de aplicație se parsează în câmpurile cheltuielii', async () => {
    const raspuns = await POST(cerereXml(genereazaEFacturaXml(facturaPrimita)));
    expect(raspuns.status).toBe(200);
    const body = await raspuns.json();
    expect(body.furnizor).toBe('DEDEMAN SRL');
    expect(body.suma).toBe(350.5);
    expect(body.data).toBe('2026-07-01');
    expect(body.descriere).toContain('DED-778');
  });

  it('XML invalid → 400', async () => {
    expect((await POST(cerereXml('<nu-e-factura/>'))).status).toBe(400);
  });

  it('body gol → 400', async () => {
    expect((await POST(cerereXml(''))).status).toBe(400);
  });
});
