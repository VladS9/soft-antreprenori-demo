import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../../../lib/types';
import { salveazaFactura } from '../../../lib/server/facturi-stocate';
import { salveazaCheltuiala } from '../../../lib/server/cheltuieli-stocate';
import { GET } from './route';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '1',
  dataEmitere: '2026-07-09',
  dataScadenta: null,
  linii: [],
  totaluriPerCota: [],
  totalFaraTVA: 100,
  totalTVA: 21,
  total: 121,
  moneda: 'RON',
  incredereScazuta: [],
};

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'api-proiecte-test-'));
  process.env.CALE_FACTURI = join(dosar, 'facturi.json');
  process.env.CALE_CHELTUIELI = join(dosar, 'cheltuieli.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
  delete process.env.CALE_CHELTUIELI;
});

describe('GET /api/proiecte', () => {
  it('nimic → listă goală', async () => {
    expect(await (await GET()).json()).toEqual({ proiecte: [] });
  });

  it('distinct din facturi + cheltuieli, sortat, fără null', async () => {
    salveazaFactura(facturaTest, 'Zugrăvit');
    salveazaFactura({ ...facturaTest, numar: '2' }, 'Amenajare');
    salveazaFactura({ ...facturaTest, numar: '3' }); // fără proiect
    salveazaCheltuiala({ proiect: 'Amenajare', descriere: 'x', furnizor: null, suma: 1, data: '2026-07-09', areXml: false });
    salveazaCheltuiala({ proiect: 'Instalații', descriere: 'y', furnizor: null, suma: 1, data: '2026-07-09', areXml: false });
    expect(await (await GET()).json()).toEqual({ proiecte: ['Amenajare', 'Instalații', 'Zugrăvit'] });
  });
});
