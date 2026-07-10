import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Produs } from '../types';
import { ProdusInexistent, citesteProduse, salveazaProdus, stergeProdus } from './produse-stocate';

const produsTest: Omit<Produs, 'id'> = {
  nume: 'Gresie 60x60',
  cod: 'GR-6060',
  pretUnitar: 35.05,
  cotaTVA: 21,
  pragAlerta: 10,
  contVanzare: null,
};

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'produse-test-'));
  process.env.CALE_PRODUSE = join(dosar, 'produse.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_PRODUSE;
});

describe('produse-stocate', () => {
  it('fișier inexistent → listă goală', () => {
    expect(citesteProduse()).toEqual([]);
  });

  it('round-trip cu id generat', () => {
    const salvat = salveazaProdus(produsTest);
    expect(salvat.id).toBeTruthy();
    expect(citesteProduse()).toEqual([salvat]);
  });

  it('ștergerea elimină produsul', () => {
    const a = salveazaProdus(produsTest);
    const b = salveazaProdus({ ...produsTest, nume: 'Adeziv' });
    stergeProdus(a.id);
    expect(citesteProduse()).toEqual([b]);
  });

  it('ștergere cu id inexistent → ProdusInexistent', () => {
    expect(() => stergeProdus('nu-exista')).toThrow(ProdusInexistent);
  });
});
