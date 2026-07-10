import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MiscareStoc } from '../types';
import { citesteMiscari, salveazaMiscare } from './miscari-stocate';

const miscareTest: Omit<MiscareStoc, 'id'> = {
  produsId: 'produs-1',
  tip: 'intrare',
  cantitate: 20,
  data: '2026-07-10',
  motiv: 'Recepție marfă',
};

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'miscari-test-'));
  process.env.CALE_MISCARI = join(dosar, 'miscari-stoc.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.CALE_MISCARI;
});

describe('miscari-stocate', () => {
  it('fișier inexistent → listă goală', () => {
    expect(citesteMiscari()).toEqual([]);
  });

  it('round-trip cu id generat, în ordinea salvării', () => {
    const a = salveazaMiscare(miscareTest);
    const b = salveazaMiscare({ ...miscareTest, tip: 'iesire', cantitate: 5 });
    expect(a.id).not.toBe(b.id);
    expect(citesteMiscari()).toEqual([a, b]);
  });
});
