import { NextResponse } from 'next/server';
import { citesteFacturi } from '../../../lib/server/facturi-stocate';
import { citesteCheltuieli } from '../../../lib/server/cheltuieli-stocate';

export async function GET(): Promise<Response> {
  try {
    const nume = new Set<string>();
    for (const f of citesteFacturi()) if (f.proiect) nume.add(f.proiect);
    for (const c of citesteCheltuieli()) nume.add(c.proiect);
    return NextResponse.json({ proiecte: Array.from(nume).sort((a, b) => a.localeCompare(b, 'ro')) });
  } catch (e) {
    return NextResponse.json(
      { eroare: e instanceof Error ? e.message : 'Citirea proiectelor a eșuat' },
      { status: 500 },
    );
  }
}
