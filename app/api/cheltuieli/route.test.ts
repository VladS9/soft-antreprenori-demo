import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../../../lib/types';
import { salveazaCheltuiala } from '../../../lib/server/cheltuieli-stocate';
import { citesteXmlPrimit } from '../../../lib/server/facturi-primite';
import { genereazaEFacturaXml } from '../../../lib/export/efactura-xml';
import { DELETE, GET, POST } from './route';

const bodyValid = {
  proiect: 'Amenajare Popescu',
  descriere: 'Gresie',
  furnizor: 'DEDEMAN SRL',
  suma: 350.5,
  data: '2026-07-09',
  areXml: false,
};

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
const xmlValid = () => genereazaEFacturaXml(facturaPrimita);

function cerere(metoda: string, body: unknown): Request {
  return new Request('http://test/api/cheltuieli', {
    method: metoda,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-cheltuieli-test-'));
  cale = join(dosar, 'cheltuieli.json');
  process.env.CALE_CHELTUIELI = cale;
  process.env.DOSAR_FACTURI_PRIMITE = join(dosar, 'facturi-primite');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_CHELTUIELI;
  delete process.env.DOSAR_FACTURI_PRIMITE;
});

describe('GET /api/cheltuieli', () => {
  it('fără cheltuieli → listă goală', async () => {
    const raspuns = await GET();
    expect(raspuns.status).toBe(200);
    expect(await raspuns.json()).toEqual({ cheltuieli: [] });
  });

  it('fișier corupt → 500 cu mesaj', async () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    const raspuns = await GET();
    expect(raspuns.status).toBe(500);
    expect((await raspuns.json()).eroare).toBeTruthy();
  });
});

describe('POST /api/cheltuieli', () => {
  it('cheltuială validă → 201 și persistată', async () => {
    const raspuns = await POST(cerere('POST', bodyValid));
    expect(raspuns.status).toBe(201);
    expect((await raspuns.json()).cheltuiala.id).toBeTruthy();
    expect((await (await GET()).json()).cheltuieli).toHaveLength(1);
  });

  it('proiect cu spații în plus → salvat trimmed', async () => {
    const raspuns = await POST(cerere('POST', { ...bodyValid, proiect: '  Amenajare  ' }));
    expect(raspuns.status).toBe(201);
    expect((await raspuns.json()).cheltuiala.proiect).toBe('Amenajare');
  });

  it.each([
    ['sumă zero', { ...bodyValid, suma: 0 }],
    ['sumă negativă', { ...bodyValid, suma: -5 }],
    ['proiect gol', { ...bodyValid, proiect: '' }],
    ['descriere goală', { ...bodyValid, descriere: '' }],
    ['dată invalidă', { ...bodyValid, data: '2026-13-99' }],
  ])('%s → 400', async (_nume, body) => {
    expect((await POST(cerere('POST', body))).status).toBe(400);
  });

  it('cu XML valid → areXml true și fișierul salvat pe disc', async () => {
    const raspuns = await POST(cerere('POST', { ...bodyValid, xml: xmlValid() }));
    expect(raspuns.status).toBe(201);
    const { cheltuiala } = await raspuns.json();
    expect(cheltuiala.areXml).toBe(true);
    expect(citesteXmlPrimit(cheltuiala.id)).toContain('CIUS-RO');
  });

  it('scrierea fișierului XML eșuează → rollback: 500 și nicio cheltuială', async () => {
    // părintele dosarului e un FIȘIER obișnuit → mkdirSync aruncă la salvare
    const blocaj = join(dosar, 'blocaj');
    writeFileSync(blocaj, 'nu sunt dosar', 'utf-8');
    process.env.DOSAR_FACTURI_PRIMITE = join(blocaj, 'facturi-primite');

    const raspuns = await POST(cerere('POST', { ...bodyValid, xml: xmlValid() }));

    expect(raspuns.status).toBe(500);
    expect((await (await GET()).json()).cheltuieli).toEqual([]);
  });

  it('cu XML invalid → 400 și nimic salvat', async () => {
    const raspuns = await POST(cerere('POST', { ...bodyValid, xml: '<nu-e-factura/>' }));
    expect(raspuns.status).toBe(400);
    expect((await (await GET()).json()).cheltuieli).toEqual([]);
  });

  it('fără XML → areXml false, comportament neschimbat', async () => {
    const raspuns = await POST(cerere('POST', bodyValid));
    expect((await raspuns.json()).cheltuiala.areXml).toBe(false);
  });
});

describe('DELETE /api/cheltuieli', () => {
  it('șterge cheltuiala', async () => {
    const salvata = salveazaCheltuiala(bodyValid);
    const raspuns = await DELETE(cerere('DELETE', { id: salvata.id }));
    expect(raspuns.status).toBe(200);
    expect((await (await GET()).json()).cheltuieli).toEqual([]);
  });

  it('id inexistent → 404', async () => {
    expect((await DELETE(cerere('DELETE', { id: 'nu-exista' }))).status).toBe(404);
  });

  it('body invalid → 400', async () => {
    expect((await DELETE(cerere('DELETE', { gresit: true }))).status).toBe(400);
  });

  it('ștergerea cheltuielii șterge și XML-ul de pe disc', async () => {
    const { cheltuiala } = await (await POST(cerere('POST', { ...bodyValid, xml: xmlValid() }))).json();
    expect(citesteXmlPrimit(cheltuiala.id)).not.toBeNull();
    await DELETE(cerere('DELETE', { id: cheltuiala.id }));
    expect(citesteXmlPrimit(cheltuiala.id)).toBeNull();
  });
});
