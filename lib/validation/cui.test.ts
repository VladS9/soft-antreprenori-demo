import { describe, it, expect } from 'vitest';
import { esteCuiValid } from './cui';

describe('esteCuiValid', () => {
  // 18547290: corp 1854729 → 0*7+0*5+1*3+8*2+5*1+4*7+7*5+2*3+9*2 = 111; 111*10 % 11 = 10 → 0 ✓
  it('acceptă CUI valid fără prefix', () => {
    expect(esteCuiValid('18547290')).toBe(true);
  });

  // 12345674: corp 1234567 → suma produselor 95; 950 % 11 = 4 ✓
  it('acceptă CUI valid cu altă cifră de control', () => {
    expect(esteCuiValid('12345674')).toBe(true);
  });

  it('acceptă prefix RO și spații', () => {
    expect(esteCuiValid('RO18547290')).toBe(true);
    expect(esteCuiValid(' ro 18547290 ')).toBe(true);
  });

  it('respinge cifra de control greșită', () => {
    expect(esteCuiValid('12345678')).toBe(false);
    expect(esteCuiValid('18547291')).toBe(false);
  });

  it('respinge non-numeric și lungimi imposibile', () => {
    expect(esteCuiValid('ABC')).toBe(false);
    expect(esteCuiValid('')).toBe(false);
    expect(esteCuiValid('1')).toBe(false); // doar cifra de control, fără corp
    expect(esteCuiValid('12345678901')).toBe(false); // 11 cifre, peste maxim 10
  });
});
