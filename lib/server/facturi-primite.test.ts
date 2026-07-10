import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { citesteXmlPrimit, salveazaXmlPrimit, stergeXmlPrimit } from './facturi-primite';

let dosar: string;

beforeEach(() => {
  dosar = mkdtempSync(join(tmpdir(), 'facturi-primite-test-'));
  process.env.DOSAR_FACTURI_PRIMITE = join(dosar, 'facturi-primite');
});

afterEach(() => {
  rmSync(dosar, { recursive: true, force: true });
  delete process.env.DOSAR_FACTURI_PRIMITE;
});

describe('facturi-primite', () => {
  it('round-trip: salvează și citește înapoi', () => {
    salveazaXmlPrimit('ch-1', '<Invoice>test</Invoice>');
    expect(citesteXmlPrimit('ch-1')).toBe('<Invoice>test</Invoice>');
  });

  it('fișier inexistent → null', () => {
    expect(citesteXmlPrimit('nu-exista')).toBeNull();
  });

  it('ștergerea elimină fișierul și e idempotentă', () => {
    salveazaXmlPrimit('ch-2', '<Invoice/>');
    stergeXmlPrimit('ch-2');
    expect(citesteXmlPrimit('ch-2')).toBeNull();
    expect(() => stergeXmlPrimit('ch-2')).not.toThrow();
  });
});
