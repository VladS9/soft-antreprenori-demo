import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { POST } from './route';
import { salveazaProdus } from '../../../lib/server/produse-stocate';
import { citesteMiscari } from '../../../lib/server/miscari-stocate';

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
  process.env.CALE_PRODUSE = join(dosar, 'produse.json');
  process.env.CALE_MISCARI = join(dosar, 'miscari-stoc.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
  delete process.env.CALE_PRODUSE;
  delete process.env.CALE_MISCARI;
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

  it.each([
    ['dataEmitere', '2026-07-09</cbc:IssueDate><x/>'],
    ['dataEmitere', '09.07.2026'],
    ['dataScadenta', 'mâine'],
    ['moneda', 'RON"><y/>'],
    ['moneda', 'lei'],
  ])('%s invalid (%s) → 400 și nimic salvat', async (camp, valoare) => {
    const raspuns = await POST(cerere({ factura: { ...factura, [camp]: valoare } }));
    expect(raspuns.status).toBe(400);
    expect(existsSync(cale)).toBe(false);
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

  it('cu produseLinii → mișcare de ieșire cu motivul facturii', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: null });
    const raspuns = await POST(cerere({ factura, produseLinii: [p.id] }));
    expect(raspuns.status).toBe(200);
    const miscari = citesteMiscari();
    expect(miscari).toHaveLength(1);
    expect(miscari[0]).toMatchObject({
      produsId: p.id,
      tip: 'iesire',
      cantitate: 1,
      data: factura.dataEmitere,
      motiv: 'Factura FM-42',
    });
  });

  it('linie fără produs (null) → nicio mișcare pentru ea', async () => {
    await POST(cerere({ factura, produseLinii: [null] }));
    expect(citesteMiscari()).toEqual([]);
  });

  it('produseLinii cu lungime greșită → 400 și nimic salvat', async () => {
    const raspuns = await POST(cerere({ factura, produseLinii: [null, null] }));
    expect(raspuns.status).toBe(400);
    expect(existsSync(cale) ? JSON.parse(readFileSync(cale, 'utf-8')) : []).toEqual([]);
  });

  it('produs inexistent → 400 și nimic salvat', async () => {
    const raspuns = await POST(cerere({ factura, produseLinii: ['nu-exista'] }));
    expect(raspuns.status).toBe(400);
    expect((await raspuns.json()).eroare).toContain('nu-exista');
  });

  it('fără produseLinii → comportament neschimbat, nicio mișcare', async () => {
    await POST(cerere({ factura }));
    expect(citesteMiscari()).toEqual([]);
  });

  it('cantitate negativă pe linie → nicio mișcare pentru ea', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: null });
    const facturaCuNegativ = {
      ...factura,
      linii: [{ ...factura.linii[0], cantitate: -1 }],
    };
    const raspuns = await POST(cerere({ factura: facturaCuNegativ, produseLinii: [p.id] }));
    expect(raspuns.status).toBe(200);
    expect(citesteMiscari()).toEqual([]);
  });

  it('două linii → mișcare doar pentru linia cu produs, cu cantitatea corectă', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: null });
    const facturaDouaLinii = {
      ...factura,
      linii: [
        { ...factura.linii[0], cantitate: 2 },
        { ...factura.linii[0], cantitate: 7 },
      ],
    };
    const raspuns = await POST(cerere({ factura: facturaDouaLinii, produseLinii: [null, p.id] }));
    expect(raspuns.status).toBe(200);
    const miscari = citesteMiscari();
    expect(miscari).toHaveLength(1);
    expect(miscari[0]).toMatchObject({ produsId: p.id, cantitate: 7 });
  });

  it('produseLinii se salvează pe factura emisă', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: null });
    await POST(cerere({ factura, produseLinii: [p.id] }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].produseLinii).toEqual([p.id]);
  });

  it('judetClient se salvează cu majuscule; absent → null', async () => {
    await POST(cerere({ factura, judetClient: 'ab' }));
    await POST(cerere({ factura: { ...factura, numar: '43' } }));
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].judetClient).toBe('AB');
    expect(salvate[1].judetClient).toBeNull();
  });

  it('judetClient gol → null, nu 400 (spec: gol/absent → null)', async () => {
    const raspuns = await POST(cerere({ factura, judetClient: '' }));
    expect(raspuns.status).toBe(200);
    const salvate = JSON.parse(readFileSync(cale, 'utf-8'));
    expect(salvate[0].judetClient).toBeNull();
  });

  it.each([['ABC'], ['1A'], ['A B']])('judetClient invalid %s → 400', async (judet) => {
    const raspuns = await POST(cerere({ factura, judetClient: judet }));
    expect(raspuns.status).toBe(400);
  });
});
