import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { citesteColectie, scrieColectie } from './stocare';

const SchemaTest = z.array(z.object({ nume: z.string() }));

let dosar: string;
let cale: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'stocare-test-'));
  cale = join(dosar, 'colectie.json');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
});

describe('citesteColectie', () => {
  it('fișier inexistent → listă goală', () => {
    expect(citesteColectie(cale, SchemaTest)).toEqual([]);
  });

  it('JSON invalid → eroare explicită care numește calea', () => {
    writeFileSync(cale, 'nu e json', 'utf-8');
    expect(() => citesteColectie(cale, SchemaTest)).toThrow(cale);
  });

  it('structură neașteptată → eroare explicită', () => {
    writeFileSync(cale, JSON.stringify([{ altceva: 1 }]), 'utf-8');
    expect(() => citesteColectie(cale, SchemaTest)).toThrow(/structur/i);
  });
});

describe('scrieColectie', () => {
  it('round-trip prin citesteColectie', () => {
    scrieColectie(cale, [{ nume: 'a' }, { nume: 'b' }]);
    expect(citesteColectie(cale, SchemaTest)).toEqual([{ nume: 'a' }, { nume: 'b' }]);
  });

  it('creează directorul dacă lipsește', () => {
    const adanc = join(dosar, 'sub', 'dosar', 'colectie.json');
    scrieColectie(adanc, [{ nume: 'a' }]);
    expect(JSON.parse(readFileSync(adanc, 'utf-8'))).toEqual([{ nume: 'a' }]);
  });
});
