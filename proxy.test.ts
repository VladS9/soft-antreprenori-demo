import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';

function cerere(metoda: string, antete: Record<string, string>): NextRequest {
  return new NextRequest('http://localhost:3000/api/produse', {
    method: metoda,
    headers: { host: 'localhost:3000', ...antete },
  });
}

describe('proxy anti-CSRF pe /api', () => {
  it.each([
    ['alt site', 'https://site-strain.example'],
    ['alt port', 'http://localhost:4000'],
    ['origine opacă', 'null'],
  ])('POST din %s → 403', async (_nume, origin) => {
    const raspuns = proxy(cerere('POST', { origin }));
    expect(raspuns.status).toBe(403);
    expect((await raspuns.json()).eroare).toBeTruthy();
  });

  it.each([['PATCH'], ['DELETE']])('%s din alt site → 403', (metoda) => {
    expect(proxy(cerere(metoda, { origin: 'https://site-strain.example' })).status).toBe(403);
  });

  it('POST din aplicație → trece', () => {
    expect(proxy(cerere('POST', { origin: 'http://localhost:3000' })).status).toBe(200);
  });

  it('POST fără Origin (curl, scripturi) → trece', () => {
    expect(proxy(cerere('POST', {})).status).toBe(200);
  });

  it('GET → trece', () => {
    expect(proxy(cerere('GET', { origin: 'https://site-strain.example' })).status).toBe(200);
  });
});
