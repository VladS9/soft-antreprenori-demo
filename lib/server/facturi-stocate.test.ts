import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FacturaExtrasa } from '../types';
import {
  FacturaInexistenta,
  actualizeazaSpv,
  citesteFacturi,
  marcheazaIncasata,
  salveazaFactura,
} from './facturi-stocate';

const facturaTest: FacturaExtrasa = {
  furnizor: { nume: 'FIRMA MEA SRL', cui: 'RO14399840' },
  client: { nume: 'CLIENT SRL', cui: 'RO18547290' },
  serie: 'FM',
  numar: '42',
  dataEmitere: '2026-07-09',
  dataScadenta: '2026-08-09',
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

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'facturi-test-'));
  cale = join(dosar, 'facturi.json');
  process.env.CALE_FACTURI = cale;
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_FACTURI;
});

describe('citesteFacturi', () => {
  it('fișier inexistent → listă goală (prima rulare)', () => {
    expect(citesteFacturi()).toEqual([]);
  });

  it('fișier cu JSON invalid → eroare explicită', () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    expect(() => citesteFacturi()).toThrow(/corupt|valid/i);
  });

  it('fișier cu structură neașteptată → eroare explicită', () => {
    writeFileSync(cale, JSON.stringify([{ altceva: true }]), 'utf-8');
    expect(() => citesteFacturi()).toThrow(/structur/i);
  });
});

describe('salveazaFactura', () => {
  it('round-trip: salvează și citește înapoi, cu id și neîncasată', () => {
    const emisa = salveazaFactura(facturaTest);
    expect(emisa.id).toBeTruthy();
    expect(emisa.dataIncasarii).toBeNull();
    expect(emisa.total).toBe(121);

    const citite = citesteFacturi();
    expect(citite).toHaveLength(1);
    expect(citite[0]).toEqual(emisa);
  });

  it('două salvări → două facturi cu id-uri diferite', () => {
    const a = salveazaFactura(facturaTest);
    const b = salveazaFactura({ ...facturaTest, numar: '43' });
    expect(a.id).not.toBe(b.id);
    expect(citesteFacturi()).toHaveLength(2);
  });

  it('fișier corupt → aruncă și NU suprascrie conținutul', () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    expect(() => salveazaFactura(facturaTest)).toThrow();
    expect(readFileSync(cale, 'utf-8')).toBe('nu e json');
  });

  it('fără proiect → proiect null', () => {
    expect(salveazaFactura(facturaTest).proiect).toBeNull();
  });

  it('cu proiect → proiectul salvat și citit înapoi', () => {
    salveazaFactura(facturaTest, 'Amenajare Popescu');
    expect(citesteFacturi()[0].proiect).toBe('Amenajare Popescu');
  });

  it('facturi vechi fără câmpul proiect se citesc cu proiect null', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].proiect; // simulează o înregistrare dinainte de acest câmp
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({ ...emisa, proiect: null });
  });

  it('fără produseLinii → null', () => {
    expect(salveazaFactura(facturaTest).produseLinii).toBeNull();
  });

  it('cu produseLinii → salvate și citite înapoi', () => {
    salveazaFactura(facturaTest, null, ['produs-1']);
    expect(citesteFacturi()[0].produseLinii).toEqual(['produs-1']);
  });

  it('facturi vechi fără câmpul produseLinii se citesc cu null', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].produseLinii;
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({ ...emisa, produseLinii: null });
  });

  it('fără judetClient → null; cu judetClient → salvat', () => {
    expect(salveazaFactura(facturaTest).judetClient).toBeNull();
    salveazaFactura(facturaTest, null, null, 'AB');
    expect(citesteFacturi()[1].judetClient).toBe('AB');
  });

  it('facturi vechi fără câmpul judetClient se citesc cu null', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].judetClient;
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({ ...emisa, judetClient: null });
  });
});

describe('marcheazaIncasata', () => {
  it('setează data încasării și persistă', () => {
    const emisa = salveazaFactura(facturaTest);
    const marcata = marcheazaIncasata(emisa.id, '2026-07-15');
    expect(marcata.dataIncasarii).toBe('2026-07-15');
    expect(citesteFacturi()[0].dataIncasarii).toBe('2026-07-15');
  });

  it('null anulează încasarea (greșelile există)', () => {
    const emisa = salveazaFactura(facturaTest);
    marcheazaIncasata(emisa.id, '2026-07-15');
    marcheazaIncasata(emisa.id, null);
    expect(citesteFacturi()[0].dataIncasarii).toBeNull();
  });

  it('id inexistent → FacturaInexistenta', () => {
    expect(() => marcheazaIncasata('nu-exista', '2026-07-15')).toThrow(FacturaInexistenta);
  });
});

describe('actualizeazaSpv', () => {
  it('factura nouă are spv netrimisă implicit', () => {
    const emisa = salveazaFactura(facturaTest);
    expect(emisa.spv).toEqual({ stare: 'netrimisa', idIncarcare: null, mesaj: null });
  });

  it('setează starea SPV și persistă', () => {
    const emisa = salveazaFactura(facturaTest);
    actualizeazaSpv(emisa.id, { stare: 'in_curs', idIncarcare: '5006096656', mesaj: null });
    expect(citesteFacturi()[0].spv).toEqual({
      stare: 'in_curs',
      idIncarcare: '5006096656',
      mesaj: null,
    });
  });

  it('id inexistent → FacturaInexistenta', () => {
    expect(() =>
      actualizeazaSpv('nu-exista', { stare: 'trimisa', idIncarcare: '1', mesaj: null }),
    ).toThrow(FacturaInexistenta);
  });

  it('facturi vechi fără câmpul spv se citesc cu spv netrimisă', () => {
    const emisa = salveazaFactura(facturaTest);
    const brut = JSON.parse(readFileSync(cale, 'utf-8'));
    delete brut[0].spv;
    writeFileSync(cale, JSON.stringify(brut), 'utf-8');
    expect(citesteFacturi()[0]).toEqual({
      ...emisa,
      spv: { stare: 'netrimisa', idIncarcare: null, mesaj: null },
    });
  });
});
