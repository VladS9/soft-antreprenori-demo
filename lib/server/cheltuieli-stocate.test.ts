import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Cheltuiala } from '../types';
import {
  CheltuialaInexistenta,
  citesteCheltuieli,
  salveazaCheltuiala,
  stergeCheltuiala,
} from './cheltuieli-stocate';

const cheltuialaTest: Omit<Cheltuiala, 'id'> = {
  proiect: 'Amenajare Popescu',
  descriere: 'Gresie și adeziv',
  furnizor: 'DEDEMAN SRL',
  suma: 350.5,
  data: '2026-07-09',
  areXml: false,
};

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'cheltuieli-test-'));
  process.env.CALE_CHELTUIELI = join(dosar, 'cheltuieli.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_CHELTUIELI;
});

describe('cheltuieli-stocate', () => {
  it('fișier inexistent → listă goală', () => {
    expect(citesteCheltuieli()).toEqual([]);
  });

  it('round-trip: salvează și citește înapoi, cu id generat', () => {
    const salvata = salveazaCheltuiala(cheltuialaTest);
    expect(salvata.id).toBeTruthy();
    expect(citesteCheltuieli()).toEqual([salvata]);
  });

  it('două salvări → id-uri diferite', () => {
    const a = salveazaCheltuiala(cheltuialaTest);
    const b = salveazaCheltuiala({ ...cheltuialaTest, descriere: 'Transport' });
    expect(a.id).not.toBe(b.id);
    expect(citesteCheltuieli()).toHaveLength(2);
  });

  it('ștergerea elimină cheltuiala și persistă', () => {
    const a = salveazaCheltuiala(cheltuialaTest);
    const b = salveazaCheltuiala({ ...cheltuialaTest, descriere: 'Transport' });
    stergeCheltuiala(a.id);
    expect(citesteCheltuieli()).toEqual([b]);
  });

  it('ștergere cu id inexistent → CheltuialaInexistenta', () => {
    expect(() => stergeCheltuiala('nu-exista')).toThrow(CheltuialaInexistenta);
  });

  it('cheltuielile vechi fără câmpul areXml se citesc cu false', () => {
    const salvata = salveazaCheltuiala(cheltuialaTest);
    const brut = JSON.parse(readFileSync(process.env.CALE_CHELTUIELI as string, 'utf-8'));
    delete brut[0].areXml;
    writeFileSync(process.env.CALE_CHELTUIELI as string, JSON.stringify(brut), 'utf-8');
    expect(citesteCheltuieli()[0]).toEqual({ ...salvata, areXml: false });
  });
});
