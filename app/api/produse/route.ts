import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ProdusInexistent,
  citesteProduse,
  salveazaProdus,
  stergeProdus,
} from '../../../lib/server/produse-stocate';
import { citesteMiscari } from '../../../lib/server/miscari-stocate';

function mesajEroare(e: unknown, implicit: string): string {
  return e instanceof Error ? e.message : implicit;
}

export async function GET(): Promise<Response> {
  try {
    return NextResponse.json({ produse: citesteProduse() });
  } catch (e) {
    return NextResponse.json({ eroare: mesajEroare(e, 'Citirea produselor a eșuat') }, { status: 500 });
  }
}

const PostSchema = z.object({
  nume: z.string().trim().min(1),
  cod: z.string().nullable(),
  pretUnitar: z.number().min(0),
  cotaTVA: z.number().min(0),
  pragAlerta: z.number().nullable(),
  contVanzare: z.string().trim().optional().nullable(),
});

export async function POST(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }
  const parsat = PostSchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json(
      { eroare: 'Date invalide: aștept { nume, cod, pretUnitar >= 0, cotaTVA >= 0, pragAlerta, contVanzare? }' },
      { status: 400 },
    );
  }
  try {
    if (citesteProduse().some((p) => p.nume === parsat.data.nume)) {
      return NextResponse.json({ eroare: 'Există deja un produs cu numele acesta.' }, { status: 409 });
    }
    const produs = salveazaProdus({
      ...parsat.data,
      contVanzare: parsat.data.contVanzare || null,
    });
    return NextResponse.json({ produs }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ eroare: mesajEroare(e, 'Salvarea produsului a eșuat') }, { status: 500 });
  }
}

const DeleteSchema = z.object({ id: z.string() });

export async function DELETE(cerere: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await cerere.json();
  } catch {
    return NextResponse.json({ eroare: 'Body-ul nu este JSON valid' }, { status: 400 });
  }
  const parsat = DeleteSchema.safeParse(body);
  if (!parsat.success) {
    return NextResponse.json({ eroare: 'Date invalide: aștept { id }' }, { status: 400 });
  }
  try {
    const areMiscari = citesteMiscari().some((m) => m.produsId === parsat.data.id);
    if (areMiscari) {
      return NextResponse.json(
        { eroare: 'Produsul are mișcări de stoc — istoricul nu se șterge.' },
        { status: 409 },
      );
    }
    stergeProdus(parsat.data.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const status = e instanceof ProdusInexistent ? 404 : 500;
    return NextResponse.json({ eroare: mesajEroare(e, 'Ștergerea a eșuat') }, { status });
  }
}
