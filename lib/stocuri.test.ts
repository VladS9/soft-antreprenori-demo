import { describe, expect, it } from 'vitest';
import type { MiscareStoc, Produs } from './types';
import { stareStoc, stocuriCurente } from './stocuri';

function miscare(schimbari: Partial<MiscareStoc>): MiscareStoc {
  return {
    id: 'm-test',
    produsId: 'p1',
    tip: 'intrare',
    cantitate: 10,
    data: '2026-07-10',
    motiv: 'Recepție marfă',
    ...schimbari,
  };
}

function produs(schimbari: Partial<Produs>): Produs {
  return {
    id: 'p1',
    nume: 'Gresie',
    cod: null,
    pretUnitar: 35,
    cotaTVA: 21,
    pragAlerta: null,
    contVanzare: null,
    ...schimbari,
  };
}

describe('stocuriCurente', () => {
  it('nimic → map gol', () => {
    expect(stocuriCurente([]).size).toBe(0);
  });

  it('intrări minus ieșiri, pe produs', () => {
    const stocuri = stocuriCurente([
      miscare({ id: 'a', produsId: 'p1', tip: 'intrare', cantitate: 20 }),
      miscare({ id: 'b', produsId: 'p1', tip: 'iesire', cantitate: 5 }),
      miscare({ id: 'c', produsId: 'p2', tip: 'iesire', cantitate: 3 }),
    ]);
    expect(stocuri.get('p1')).toBe(15);
    expect(stocuri.get('p2')).toBe(-3);
  });

  it('cantități zecimale se rotunjesc la 2 zecimale', () => {
    const stocuri = stocuriCurente([
      miscare({ id: 'a', tip: 'intrare', cantitate: 0.1 }),
      miscare({ id: 'b', tip: 'intrare', cantitate: 0.2 }),
    ]);
    expect(stocuri.get('p1')).toBe(0.3);
  });
});

describe('stareStoc', () => {
  it('fără prag, stoc pozitiv → ok', () => {
    expect(stareStoc(produs({ pragAlerta: null }), 100)).toBe('ok');
  });

  it('stoc sub sau egal cu pragul → sub_prag', () => {
    expect(stareStoc(produs({ pragAlerta: 10 }), 10)).toBe('sub_prag');
    expect(stareStoc(produs({ pragAlerta: 10 }), 3)).toBe('sub_prag');
    expect(stareStoc(produs({ pragAlerta: 10 }), 11)).toBe('ok');
  });

  it('stoc negativ → negativ, chiar și cu prag setat', () => {
    expect(stareStoc(produs({ pragAlerta: 10 }), -2)).toBe('negativ');
    expect(stareStoc(produs({ pragAlerta: null }), -1)).toBe('negativ');
  });

  it('produs absent din mișcări = stoc 0 → sub_prag dacă pragul e 0 sau mai mare', () => {
    expect(stareStoc(produs({ pragAlerta: 0 }), 0)).toBe('sub_prag');
  });
});
