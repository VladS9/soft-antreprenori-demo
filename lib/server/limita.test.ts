import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { evalueazaLimita } from './limita';

const SECRET = 'secret-de-test';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-07-09T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('evalueazaLimita', () => {
  it('fără cookie → permis, cookie nou cu contor 1', () => {
    const r = evalueazaLimita(undefined, SECRET);
    expect(r.permis).toBe(true);
    expect(r.cookieNou).toContain('2026-07-09.1.');
  });

  it('permite 5 cereri, o respinge pe a 6-a', () => {
    let cookie: string | undefined;
    for (let i = 1; i <= 5; i++) {
      const r = evalueazaLimita(cookie, SECRET);
      expect(r.permis).toBe(true);
      cookie = r.cookieNou;
    }
    expect(evalueazaLimita(cookie, SECRET).permis).toBe(false);
  });

  it('cookie falsificat (contor rescris de mână) → tratat ca lipsă', () => {
    const bun = evalueazaLimita(undefined, SECRET).cookieNou!;
    const falsificat = bun.replace('.1.', '.0.');
    const r = evalueazaLimita(falsificat, SECRET);
    expect(r.permis).toBe(true);
    expect(r.cookieNou).toContain('.1.');
  });

  it('a doua zi contorul pornește de la zero', () => {
    let cookie: string | undefined;
    for (let i = 1; i <= 5; i++) cookie = evalueazaLimita(cookie, SECRET).cookieNou;
    vi.setSystemTime(new Date('2026-07-10T00:01:00Z'));
    expect(evalueazaLimita(cookie, SECRET).permis).toBe(true);
  });
});
