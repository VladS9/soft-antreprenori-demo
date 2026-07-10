import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  CheltuialaInexistenta,
  citesteCheltuieli,
  salveazaCheltuiala,
  stergeCheltuiala,
} from '../../../lib/server/cheltuieli-stocate';
import { salveazaXmlPrimit, stergeXmlPrimit } from '../../../lib/server/facturi-primite';
import { parseazaEFactura } from '../../../lib/import/efactura';

function mesajEroare(e: unknown, implicit: string): string {
  return e instanceof Error ? e.message : implicit;
}

export async function GET(): Promise<Response> {
  try {
    return NextResponse.json({ cheltuieli: citesteCheltuieli() });
  } catch (e) {
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Citirea cheltuielilor a eșuat') },
      { status: 500 },
    );
  }
}

const PostSchema = z.object({
  proiect: z.string().trim().min(1),
  descriere: z.string().trim().min(1),
  furnizor: z.string().nullable(),
  suma: z.number().positive(),
  data: z.iso.date(),
  xml: z.string().optional(),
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
      { eroare: 'Date invalide: aștept { proiect, descriere, furnizor, suma > 0, data ISO }' },
      { status: 400 },
    );
  }

  const { xml, ...date } = parsat.data;
  if (xml) {
    try {
      parseazaEFactura(xml); // validăm ÎNAINTE de orice scriere
    } catch {
      return NextResponse.json(
        { eroare: 'XML-ul nu a putut fi citit ca e-Factura. Cheltuiala nu a fost salvată.' },
        { status: 400 },
      );
    }
  }

  try {
    const cheltuiala = salveazaCheltuiala({ ...date, areXml: Boolean(xml) });
    if (xml) {
      try {
        salveazaXmlPrimit(cheltuiala.id, xml);
      } catch (e) {
        // fără cheltuială-fantomă cu areXml true și fișier lipsă
        stergeCheltuiala(cheltuiala.id);
        return NextResponse.json(
          { eroare: mesajEroare(e, 'Salvarea fișierului XML a eșuat') },
          { status: 500 },
        );
      }
    }
    return NextResponse.json({ cheltuiala }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { eroare: mesajEroare(e, 'Salvarea cheltuielii a eșuat') },
      { status: 500 },
    );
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
    stergeCheltuiala(parsat.data.id);
    try {
      stergeXmlPrimit(parsat.data.id);
    } catch {
      // cheltuiala e deja ștearsă; un .xml orfan e inofensiv (id-urile nu se refolosesc)
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const status = e instanceof CheltuialaInexistenta ? 404 : 500;
    return NextResponse.json({ eroare: mesajEroare(e, 'Ștergerea a eșuat') }, { status });
  }
}
