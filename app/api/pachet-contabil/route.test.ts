import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import type { FacturaExtrasa } from '../../../lib/types';
import { marcheazaIncasata, salveazaFactura } from '../../../lib/server/facturi-stocate';
import { salveazaCheltuiala } from '../../../lib/server/cheltuieli-stocate';
import { salveazaProdus } from '../../../lib/server/produse-stocate';
import { genereazaEFacturaXml } from '../../../lib/export/efactura-xml';
import { salveazaXmlPrimit } from '../../../lib/server/facturi-primite';
import { GET } from './route';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '42',
  dataEmitere: '2026-06-15',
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

const facturaPrimita = {
  ...facturaTest,
  furnizor: { nume: 'DEDEMAN SRL', cui: 'RO18547290' },
  client: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  serie: 'DED',
  numar: '778',
  dataEmitere: '2026-06-22',
};

function cerere(query: string): Request {
  return new Request(`http://test/api/pachet-contabil${query}`);
}

let dosar: string;
let caleFacturi: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'pachet-test-'));
  caleFacturi = join(dosar, 'facturi.json');
  process.env.CALE_FACTURI = caleFacturi;
  process.env.CALE_PRODUSE = join(dosar, 'produse.json');
  process.env.CALE_CHELTUIELI = join(dosar, 'cheltuieli.json');
  process.env.DOSAR_FACTURI_PRIMITE = join(dosar, 'facturi-primite');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
  delete process.env.CALE_PRODUSE;
  delete process.env.CALE_CHELTUIELI;
  delete process.env.DOSAR_FACTURI_PRIMITE;
});

describe('GET /api/pachet-contabil', () => {
  it('fără parametrul luna → 400', async () => {
    expect((await GET(cerere(''))).status).toBe(400);
  });

  it.each([['2026-13'], ['2026-00'], ['iunie'], ['2026-6']])('luna invalidă %s → 400', async (luna) => {
    expect((await GET(cerere(`?luna=${luna}`))).status).toBe(400);
  });

  it('lună fără nicio mișcare → 404 cu mesaj', async () => {
    salveazaFactura(facturaTest); // emisă în iunie, cerem august
    const raspuns = await GET(cerere('?luna=2026-08'));
    expect(raspuns.status).toBe(404);
    expect((await raspuns.json()).eroare).toContain('2026-08');
  });

  it('lună cu emisă + încasare + plată → zip cu XML Saga și registru', async () => {
    const emisa = salveazaFactura(facturaTest);
    marcheazaIncasata(emisa.id, '2026-06-20');
    salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: 'DEDEMAN SRL',
      suma: 40,
      data: '2026-06-22',
      areXml: false,
    });

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    expect(raspuns.headers.get('Content-Type')).toBe('application/zip');
    expect(raspuns.headers.get('Content-Disposition')).toContain('pachet-contabil-2026-06.zip');

    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const nume = Object.keys(zip.files).sort();
    expect(nume).toEqual(['F_14399840_FM-42_15.06.2026.xml', 'registru-casa-2026-06.xlsx']);
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).toContain('FM 42');
    expect(xml).toContain('CLIENT SRL');
  });

  it('cheltuiala cu XML intră în pachet ca factură de intrare în format Saga', async () => {
    const emisa = salveazaFactura(facturaTest);
    marcheazaIncasata(emisa.id, '2026-06-20');
    const cheltuiala = salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: 'DEDEMAN SRL',
      suma: 350.5,
      data: '2026-06-22',
      areXml: true,
    });
    salveazaXmlPrimit(cheltuiala.id, genereazaEFacturaXml(facturaPrimita));

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const nume = Object.keys(zip.files).sort();
    expect(nume).toContain('F_18547290_DED-778_22.06.2026.xml');
    const xmlIntrare = await zip.file('F_18547290_DED-778_22.06.2026.xml')!.async('string');
    expect(xmlIntrare).toContain('<FurnizorCIF>RO18547290</FurnizorCIF>');
    expect(xmlIntrare).toContain('DED 778');
  });

  it('CUI sau dată cu căi în XML-ul primit → nume de fișier fără separatori', async () => {
    const cheltuiala = salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: null,
      suma: 40,
      data: '2026-06-22',
      areXml: true,
    });
    salveazaXmlPrimit(
      cheltuiala.id,
      genereazaEFacturaXml({
        ...facturaPrimita,
        furnizor: { nume: 'X', cui: 'x/../../evadat' },
        dataEmitere: '2026-06-../../22',
      }),
    );

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const nume = Object.keys(zip.files);
    expect(nume).toHaveLength(2);
    expect(nume.filter((n) => /[\\/]/.test(n))).toEqual([]);
  });

  it('cheltuială cu areXml dar fără fișier pe disc → omisă, pachetul se generează', async () => {
    salveazaCheltuiala({
      proiect: 'Amenajare',
      descriere: 'Gresie',
      furnizor: null,
      suma: 40,
      data: '2026-06-22',
      areXml: true,
    });

    const raspuns = await GET(cerere('?luna=2026-06'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(['registru-casa-2026-06.xlsx']);
  });

  it('lună doar cu încasare (factura emisă în altă lună) → zip doar cu registrul', async () => {
    const emisa = salveazaFactura(facturaTest); // emisă în iunie
    marcheazaIncasata(emisa.id, '2026-07-03'); // încasată în iulie

    const raspuns = await GET(cerere('?luna=2026-07'));
    expect(raspuns.status).toBe(200);
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(['registru-casa-2026-07.xlsx']);
  });

  it('fișier de facturi corupt → 500', async () => {
    writeFileSync(caleFacturi, 'nu e json', 'utf-8');
    expect((await GET(cerere('?luna=2026-06'))).status).toBe(500);
  });

  it('factura cu produs cu cont de vânzare → linia din XML are Cont', async () => {
    const p = salveazaProdus({ nume: 'Servicii', cod: null, pretUnitar: 100, cotaTVA: 21, pragAlerta: null, contVanzare: '704' });
    salveazaFactura(facturaTest, null, [p.id]);

    const raspuns = await GET(cerere('?luna=2026-06'));
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).toContain('<Cont>704</Cont>');
  });

  it('produs fără cont sau șters → linia rămâne fără Cont', async () => {
    salveazaFactura(facturaTest, null, ['produs-sters']);
    const raspuns = await GET(cerere('?luna=2026-06'));
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).not.toContain('<Cont>');
  });

  it('factura cu județ → XML-ul de ieșire conține ClientJudet', async () => {
    salveazaFactura(facturaTest, null, null, 'AG');
    const raspuns = await GET(cerere('?luna=2026-06'));
    const zip = await JSZip.loadAsync(await raspuns.arrayBuffer());
    const xml = await zip.file('F_14399840_FM-42_15.06.2026.xml')!.async('string');
    expect(xml).toContain('<ClientJudet>AG</ClientJudet>');
  });
});
