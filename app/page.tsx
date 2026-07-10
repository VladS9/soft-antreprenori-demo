'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { FacturaExtrasa, LinieFactura, Produs } from '../lib/types';
import { valideazaFactura } from '../lib/validation/facturi';

interface Firma {
  nume: string;
  cui: string;
  adresa: string;
}

interface LinieForm {
  descriere: string;
  cantitate: number;
  pretUnitar: number;
  cotaTVA: number;
  produsId: string | null;
}

const COTE = [21, 11, 0];
const JUDETE: [string, string][] = [
  ['AB', 'Alba'], ['AR', 'Arad'], ['AG', 'Argeș'], ['BC', 'Bacău'], ['BH', 'Bihor'],
  ['BN', 'Bistrița-Năsăud'], ['BT', 'Botoșani'], ['BV', 'Brașov'], ['BR', 'Brăila'],
  ['B', 'București'], ['BZ', 'Buzău'], ['CS', 'Caraș-Severin'], ['CL', 'Călărași'],
  ['CJ', 'Cluj'], ['CT', 'Constanța'], ['CV', 'Covasna'], ['DB', 'Dâmbovița'],
  ['DJ', 'Dolj'], ['GL', 'Galați'], ['GR', 'Giurgiu'], ['GJ', 'Gorj'], ['HR', 'Harghita'],
  ['HD', 'Hunedoara'], ['IL', 'Ialomița'], ['IS', 'Iași'], ['IF', 'Ilfov'],
  ['MM', 'Maramureș'], ['MH', 'Mehedinți'], ['MS', 'Mureș'], ['NT', 'Neamț'],
  ['OT', 'Olt'], ['PH', 'Prahova'], ['SM', 'Satu Mare'], ['SJ', 'Sălaj'],
  ['SB', 'Sibiu'], ['SV', 'Suceava'], ['TR', 'Teleorman'], ['TM', 'Timiș'],
  ['TL', 'Tulcea'], ['VS', 'Vaslui'], ['VL', 'Vâlcea'], ['VN', 'Vrancea'],
];
const FIRMA_GOALA: Firma = { nume: '', cui: '', adresa: '' };

function azi(): string {
  return new Date().toISOString().slice(0, 10);
}

function calculeaza(linii: LinieForm[]): {
  linii: LinieFactura[];
  perCota: { cota: number; baza: number; tva: number }[];
  totalFaraTVA: number;
  totalTVA: number;
  total: number;
} {
  const complete = linii.map((l) => {
    const valoare = Math.round(l.cantitate * l.pretUnitar * 100) / 100;
    const tva = Math.round(((valoare * l.cotaTVA) / 100) * 100) / 100;
    return { ...l, valoare, tva };
  });
  const perCota = new Map<number, { cota: number; baza: number; tva: number }>();
  for (const l of complete) {
    const t = perCota.get(l.cotaTVA) ?? { cota: l.cotaTVA, baza: 0, tva: 0 };
    t.baza = Math.round((t.baza + l.valoare) * 100) / 100;
    t.tva = Math.round((t.tva + l.tva) * 100) / 100;
    perCota.set(l.cotaTVA, t);
  }
  const totalFaraTVA = Math.round(complete.reduce((s, l) => s + l.valoare, 0) * 100) / 100;
  const totalTVA = Math.round(complete.reduce((s, l) => s + l.tva, 0) * 100) / 100;
  return {
    linii: complete,
    perCota: Array.from(perCota.values()),
    totalFaraTVA,
    totalTVA,
    total: Math.round((totalFaraTVA + totalTVA) * 100) / 100,
  };
}

export default function Emitere() {
  const [firmaMea, setFirmaMea] = useState<Firma>(FIRMA_GOALA);
  const [client, setClient] = useState<Firma>(FIRMA_GOALA);
  const [avertClient, setAvertClient] = useState<string | null>(null);
  const [cautaAnaf, setCautaAnaf] = useState(false);
  const [serie, setSerie] = useState('');
  const [numar, setNumar] = useState('1');
  const [dataEmitere, setDataEmitere] = useState(azi());
  const [dataScadenta, setDataScadenta] = useState('');
  const [proiect, setProiect] = useState('');
  const [judetClient, setJudetClient] = useState('');
  const [proiecte, setProiecte] = useState<string[]>([]);
  const [produse, setProduse] = useState<Produs[]>([]);
  const [linii, setLinii] = useState<LinieForm[]>([
    { descriere: '', cantitate: 1, pretUnitar: 0, cotaTVA: 21, produsId: null },
  ]);

  useEffect(() => {
    const salvata = localStorage.getItem('firma-mea');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (salvata) setFirmaMea(JSON.parse(salvata));
  }, []);

  useEffect(() => {
    fetch('/api/proiecte')
      .then((r) => r.json())
      .then((body) => setProiecte(body.proiecte ?? []))
      .catch(() => {}); // autocomplete-ul e opțional; fără el formularul merge
    fetch('/api/produse')
      .then((r) => r.json())
      .then((body) => setProduse(body.produse ?? []))
      .catch(() => {}); // catalogul e opțional; fără el emiterea merge
  }, []);

  function salveazaFirmaMea(f: Firma) {
    setFirmaMea(f);
    localStorage.setItem('firma-mea', JSON.stringify(f));
  }

  async function completeazaDeLaAnaf(tinta: 'client' | 'firma') {
    const cui = tinta === 'client' ? client.cui : firmaMea.cui;
    setCautaAnaf(true);
    setAvertClient(null);
    try {
      const r = await fetch(`/api/firma?cui=${encodeURIComponent(cui)}`);
      const body = await r.json();
      if (!r.ok) {
        setAvertClient(body.eroare);
        return;
      }
      const gasita: Firma = { nume: body.firma.nume, cui, adresa: body.firma.adresa };
      if (tinta === 'client') {
        setClient(gasita);
        if (body.firma.inactiv) setAvertClient('Atenție: firma e declarată inactivă fiscal la ANAF.');
        else if (!body.firma.platitorTVA) setAvertClient('Firma nu e plătitoare de TVA.');
      } else {
        salveazaFirmaMea(gasita);
      }
    } catch {
      setAvertClient('Nu s-a putut contacta serverul. Încearcă din nou.');
    } finally {
      setCautaAnaf(false);
    }
  }

  const calc = useMemo(() => calculeaza(linii), [linii]);

  const factura: FacturaExtrasa = useMemo(
    () => ({
      furnizor: { nume: firmaMea.nume, cui: firmaMea.cui },
      client: { nume: client.nume, cui: client.cui },
      serie: serie.trim() || null,
      numar: numar.trim(),
      dataEmitere,
      dataScadenta: dataScadenta || null,
      linii: calc.linii,
      totaluriPerCota: calc.perCota,
      totalFaraTVA: calc.totalFaraTVA,
      totalTVA: calc.totalTVA,
      total: calc.total,
      moneda: 'RON',
      incredereScazuta: [],
    }),
    [firmaMea, client, serie, numar, dataEmitere, dataScadenta, calc],
  );

  const gataDeEmis = Boolean(
    firmaMea.nume && firmaMea.cui && client.nume && client.cui && numar.trim() &&
      calc.linii.length > 0 && calc.linii.every((l) => l.descriere && l.valoare > 0),
  );

  const erori = useMemo(() => (gataDeEmis ? valideazaFactura(factura) : []), [factura, gataDeEmis]);

  async function descarcaXml() {
    const r = await fetch('/api/emite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        factura,
        proiect: proiect.trim() || null,
        produseLinii: linii.map((l) => l.produsId),
        judetClient: judetClient.trim() || null,
      }),
    });
    if (!r.ok) {
      alert('Generarea a eșuat. Verifică datele facturii.');
      return;
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `efactura-${serie ? serie + '-' : ''}${numar}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function actualizeazaLinie(i: number, schimbare: Partial<LinieForm>) {
    setLinii((vechi) => vechi.map((l, j) => (j === i ? { ...l, ...schimbare } : l)));
  }

  return (
    <main className="container">
      <header className="antet">
        <h1>Facturare</h1>
        <p className="descriere">
          Completezi datele, aplicația calculează totalurile și îți dă XML-ul e-Factura de urcat
          în SPV. Datele firmei tale rămân salvate în browserul tău.{' '}
          <Link href="/cash-flow">Vezi cash-flow →</Link> ·{' '}
          <Link href="/proiecte">Proiecte →</Link> · <Link href="/stocuri">Stocuri →</Link>
        </p>
      </header>

      <div className="coloane-firme">
        <fieldset className="cutie-firma">
          <legend>Firma mea (furnizor)</legend>
          <label>
            CUI
            <span className="rand-cui">
              <input
                value={firmaMea.cui}
                onChange={(e) => salveazaFirmaMea({ ...firmaMea, cui: e.target.value })}
                placeholder="RO12345678"
              />
              <button type="button" disabled={cautaAnaf} onClick={() => completeazaDeLaAnaf('firma')}>
                Completează de la ANAF
              </button>
            </span>
          </label>
          <label>
            Nume
            <input
              value={firmaMea.nume}
              onChange={(e) => salveazaFirmaMea({ ...firmaMea, nume: e.target.value })}
            />
          </label>
          <label>
            Adresă
            <input
              value={firmaMea.adresa}
              onChange={(e) => salveazaFirmaMea({ ...firmaMea, adresa: e.target.value })}
            />
          </label>
        </fieldset>

        <fieldset className="cutie-firma">
          <legend>Client</legend>
          <label>
            CUI
            <span className="rand-cui">
              <input
                value={client.cui}
                onChange={(e) => setClient({ ...client, cui: e.target.value })}
                placeholder="RO87654321"
              />
              <button type="button" disabled={cautaAnaf} onClick={() => completeazaDeLaAnaf('client')}>
                {cautaAnaf ? 'Caută…' : 'Completează de la ANAF'}
              </button>
            </span>
          </label>
          <label>
            Nume
            <input value={client.nume} onChange={(e) => setClient({ ...client, nume: e.target.value })} />
          </label>
          <label>
            Adresă
            <input value={client.adresa} onChange={(e) => setClient({ ...client, adresa: e.target.value })} />
          </label>
          <label>
            Județ (opțional)
            <input
              list="lista-judete"
              value={judetClient}
              onChange={(e) => setJudetClient(e.target.value.toUpperCase())}
              placeholder="ex: AB"
              maxLength={2}
            />
            <datalist id="lista-judete">
              {JUDETE.map(([cod, nume]) => (
                <option key={cod} value={cod}>
                  {nume}
                </option>
              ))}
            </datalist>
          </label>
          {avertClient && <p className="avertisment">{avertClient}</p>}
        </fieldset>
      </div>

      <div className="rand-antet-factura">
        <label>
          Serie
          <input value={serie} onChange={(e) => setSerie(e.target.value)} placeholder="FM" />
        </label>
        <label>
          Număr
          <input value={numar} onChange={(e) => setNumar(e.target.value)} />
        </label>
        <label>
          Data emiterii
          <input type="date" value={dataEmitere} onChange={(e) => setDataEmitere(e.target.value)} />
        </label>
        <label>
          Scadență
          <input type="date" value={dataScadenta} onChange={(e) => setDataScadenta(e.target.value)} />
        </label>
        <label>
          Proiect (opțional)
          <input
            list="lista-proiecte"
            value={proiect}
            onChange={(e) => setProiect(e.target.value)}
            placeholder="ex: Amenajare Popescu"
          />
          <datalist id="lista-proiecte">
            {proiecte.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
      </div>

      {/* datalist pentru produse — ascuns din markup, folosit de input-ul de descriere */}
      <datalist id="lista-produse">
        {produse.map((p) => (
          <option key={p.id} value={p.nume} />
        ))}
      </datalist>

      <div className="tabel-scroll">
        <table className="tabel-facturi">
          <thead>
            <tr>
              <th>Descriere</th>
              <th className="num">Cant.</th>
              <th className="num">Preț unitar</th>
              <th className="num">Cotă TVA</th>
              <th className="num">Valoare</th>
              <th className="num">TVA</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {calc.linii.map((l, i) => (
              <tr key={i}>
                <td>
                  <input
                    aria-label={`Linia ${i + 1}: descriere`}
                    list="lista-produse"
                    value={l.descriere}
                    onChange={(e) => {
                      const nume = e.target.value;
                      const produs = produse.find((p) => p.nume === nume);
                      if (produs) {
                        actualizeazaLinie(i, {
                          descriere: nume,
                          produsId: produs.id,
                          pretUnitar: produs.pretUnitar,
                          cotaTVA: produs.cotaTVA,
                        });
                      } else {
                        actualizeazaLinie(i, { descriere: nume, produsId: null });
                      }
                    }}
                    placeholder="Produs sau serviciu"
                  />
                </td>
                <td className="num">
                  <input
                    aria-label={`Linia ${i + 1}: cantitate`}
                    type="number"
                    step="0.01"
                    value={l.cantitate}
                    onChange={(e) => actualizeazaLinie(i, { cantitate: Number(e.target.value) })}
                  />
                </td>
                <td className="num">
                  <input
                    aria-label={`Linia ${i + 1}: preț unitar`}
                    type="number"
                    step="0.01"
                    value={l.pretUnitar}
                    onChange={(e) => actualizeazaLinie(i, { pretUnitar: Number(e.target.value) })}
                  />
                </td>
                <td className="num">
                  <select
                    aria-label={`Linia ${i + 1}: cotă TVA`}
                    value={l.cotaTVA}
                    onChange={(e) => actualizeazaLinie(i, { cotaTVA: Number(e.target.value) })}
                  >
                    {COTE.map((c) => (
                      <option key={c} value={c}>
                        {c}%
                      </option>
                    ))}
                  </select>
                </td>
                <td className="num celula-calculata">{l.valoare.toFixed(2)}</td>
                <td className="num celula-calculata">{l.tva.toFixed(2)}</td>
                <td>
                  <button
                    type="button"
                    className="sterge-linie"
                    aria-label={`Șterge linia ${i + 1}`}
                    onClick={() => setLinii((v) => v.filter((_, j) => j !== i))}
                    disabled={linii.length === 1}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>
                <button
                  type="button"
                  className="adauga-linie"
                  onClick={() =>
                    setLinii((v) => [...v, { descriere: '', cantitate: 1, pretUnitar: 0, cotaTVA: 21, produsId: null }])
                  }
                >
                  + Adaugă linie
                </button>
              </td>
              <td className="num celula-calculata">{calc.totalFaraTVA.toFixed(2)}</td>
              <td className="num celula-calculata">{calc.totalTVA.toFixed(2)}</td>
              <td />
            </tr>
            <tr className="rand-total">
              <td colSpan={4}>Total de plată (RON)</td>
              <td colSpan={2} className="num celula-calculata total-mare">
                {calc.total.toFixed(2)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {erori.length > 0 && (
        <ul className="lista-erori">
          {erori.map((e, i) => (
            <li key={i} className={e.nivel}>
              {e.mesaj}
            </li>
          ))}
        </ul>
      )}

      <div className="butoane-export">
        <button className="btn-export" onClick={descarcaXml} disabled={!gataDeEmis}>
          Descarcă XML e-Factura (pentru SPV)
        </button>
        <button className="btn-export secundar" onClick={() => window.print()} disabled={!gataDeEmis}>
          Printează / salvează PDF
        </button>
      </div>

      <p className="descriere">
        După emitere, trimite factura în SPV din pagina de cash-flow (coloana SPV).
      </p>
    </main>
  );
}
