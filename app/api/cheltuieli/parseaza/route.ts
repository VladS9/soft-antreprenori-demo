import { NextResponse } from 'next/server';
import { parseazaEFactura } from '../../../../lib/import/efactura';

// Doar extrage câmpurile pentru pre-completarea formularului — NU salvează nimic.
export async function POST(cerere: Request): Promise<Response> {
  const xml = await cerere.text();
  if (!xml.trim()) {
    return NextResponse.json({ eroare: 'Aștept XML-ul e-Factura în body' }, { status: 400 });
  }
  try {
    const f = parseazaEFactura(xml);
    return NextResponse.json({
      furnizor: f.furnizor.nume,
      suma: f.totalFaraTVA,
      data: f.dataEmitere,
      // ponytail: ID-ul e-Factura e text liber; înlocuirea spațiilor cu '-' e o euristică de afișare — utilizatorul confirmă oricum în formular.
      descriere: `Factură ${f.numar.replace(/ /g, '-')} — ${f.furnizor.nume}`,
    });
  } catch {
    return NextResponse.json(
      { eroare: 'XML-ul nu a putut fi citit ca e-Factura. Verifică fișierul.' },
      { status: 400 },
    );
  }
}
