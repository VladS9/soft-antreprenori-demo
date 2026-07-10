'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Cheltuiala, FacturaEmisa } from '../../lib/types';
import { peProiecte } from '../../lib/proiecte';

function azi(): string {
  return new Date().toISOString().slice(0, 10);
}

interface FormCheltuiala {
  descriere: string;
  suma: string;
  data: string;
  furnizor: string;
}

const FORM_GOL: FormCheltuiala = { descriere: '', suma: '', data: '', furnizor: '' };

export default function Proiecte() {
  const [facturi, setFacturi] = useState<FacturaEmisa[] | null>(null);
  const [cheltuieli, setCheltuieli] = useState<Cheltuiala[] | null>(null);
  const [eroare, setEroare] = useState<string | null>(null);
  const [deschis, setDeschis] = useState<string | null>(null);
  const [form, setForm] = useState<FormCheltuiala>({ ...FORM_GOL, data: azi() });
  const [xmlPrimit, setXmlPrimit] = useState<string | null>(null);

  async function incarca() {
    try {
      const [rf, rc] = await Promise.all([fetch('/api/facturi'), fetch('/api/cheltuieli')]);
      const bf = await rf.json();
      const bc = await rc.json();
      if (!rf.ok) {
        setEroare(bf.eroare);
        return;
      }
      if (!rc.ok) {
        setEroare(bc.eroare);
        return;
      }
      setEroare(null);
      setFacturi(bf.facturi);
      setCheltuieli(bc.cheltuieli);
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    incarca();
  }, []);

  async function adaugaCheltuiala(proiect: string) {
    try {
      const r = await fetch('/api/cheltuieli', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proiect,
          descriere: form.descriere.trim(),
          suma: Number(form.suma),
          data: form.data,
          furnizor: form.furnizor.trim() || null,
          ...(xmlPrimit ? { xml: xmlPrimit } : {}),
        }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setForm({ ...FORM_GOL, data: azi() });
      setXmlPrimit(null);
      setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function stergeCheltuiala(id: string) {
    try {
      const r = await fetch('/api/cheltuieli', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function preCompleteazaDinXml(fisier: File) {
    try {
      const text = await fisier.text();
      const r = await fetch('/api/cheltuieli/parseaza', {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml' },
        body: text,
      });
      const body = await r.json();
      if (!r.ok) {
        setEroare(body.eroare);
        return;
      }
      setEroare(null);
      setXmlPrimit(text);
      setForm({
        descriere: body.descriere,
        suma: String(body.suma),
        data: body.data,
        furnizor: body.furnizor ?? '',
      });
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  const randuri = peProiecte(facturi ?? [], cheltuieli ?? []);
  const formValid = form.descriere.trim() !== '' && Number(form.suma) > 0 && form.data !== '';

  return (
    <main className="container">
      <header className="antet">
        <h1>Proiecte</h1>
        <p className="descriere">
          Profitabilitate pe proiect: venituri (fără TVA) minus cheltuieli. Pui numele proiectului
          pe factură la emitere; cheltuielile le adaugi aici — de mână sau din XML e-Factura.{' '}
          <Link href="/">← Emitere</Link> · <Link href="/cash-flow">Cash-flow</Link> · <Link href="/stocuri">Stocuri</Link>
        </p>
      </header>

      {eroare && <p className="avertisment">{eroare}</p>}

      <div className="tabel-scroll">
        <table className="tabel-facturi">
          <thead>
            <tr>
              <th>Proiect</th>
              <th className="num">Venituri</th>
              <th className="num">Cheltuieli</th>
              <th className="num">Profit</th>
              <th className="num">Marjă</th>
            </tr>
          </thead>
          <tbody>
            {randuri.map((r) => {
              const eDeschis = deschis === r.proiect;
              const facturiProiect = (facturi ?? []).filter((f) => f.proiect === r.proiect);
              const cheltuieliProiect = (cheltuieli ?? []).filter((c) => c.proiect === r.proiect);
              return (
                <Fragment key={r.proiect}>
                  <tr className="rand-proiect">
                    <td>
                      <button
                        type="button"
                        className="expand"
                        aria-expanded={eDeschis}
                        onClick={() => {
                          setDeschis(eDeschis ? null : r.proiect);
                          setForm({ ...FORM_GOL, data: azi() });
                          setXmlPrimit(null);
                        }}
                      >
                        {eDeschis ? '▾' : '▸'} {r.proiect}
                      </button>
                    </td>
                    <td className="num">{r.venituri.toFixed(2)}</td>
                    <td className="num">{r.cheltuieli.toFixed(2)}</td>
                    <td className={r.profit < 0 ? 'num celula-rosu' : 'num'}>
                      {r.profit.toFixed(2)}
                    </td>
                    <td className="num">{r.marja === null ? '—' : `${r.marja.toFixed(1)}%`}</td>
                  </tr>
                  {eDeschis && (
                    <tr className="rand-linii">
                      <td colSpan={5}>
                        <h3 className="titlu-detaliu">Facturi emise</h3>
                        {facturiProiect.length === 0 ? (
                          <p className="detaliu-gol">Nicio factură pe acest proiect.</p>
                        ) : (
                          <table className="tabel-linii">
                            <thead>
                              <tr>
                                <th>Factură</th>
                                <th>Data</th>
                                <th className="num">Valoare fără TVA</th>
                              </tr>
                            </thead>
                            <tbody>
                              {facturiProiect.map((f) => (
                                <tr key={f.id}>
                                  <td>{f.serie ? `${f.serie}-${f.numar}` : f.numar}</td>
                                  <td>{f.dataEmitere}</td>
                                  <td className="num">{f.totalFaraTVA.toFixed(2)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}

                        <h3 className="titlu-detaliu">Cheltuieli</h3>
                        {cheltuieliProiect.length === 0 ? (
                          <p className="detaliu-gol">Nicio cheltuială încă.</p>
                        ) : (
                          <table className="tabel-linii">
                            <thead>
                              <tr>
                                <th>Descriere</th>
                                <th>Furnizor</th>
                                <th>Data</th>
                                <th className="num">Sumă fără TVA</th>
                                <th />
                              </tr>
                            </thead>
                            <tbody>
                              {cheltuieliProiect.map((c) => (
                                <tr key={c.id}>
                                  <td>{c.descriere}</td>
                                  <td>{c.furnizor ?? '—'}</td>
                                  <td>{c.data}</td>
                                  <td className="num">{c.suma.toFixed(2)}</td>
                                  <td>
                                    <button type="button" onClick={() => stergeCheltuiala(c.id)}>
                                      Șterge
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}

                        <div className="form-cheltuiala">
                          <label>
                            Descriere
                            <input
                              value={form.descriere}
                              onChange={(e) => setForm({ ...form, descriere: e.target.value })}
                              placeholder="ex: Gresie și adeziv"
                            />
                          </label>
                          <label>
                            Sumă fără TVA
                            <input
                              type="number"
                              step="0.01"
                              value={form.suma}
                              onChange={(e) => setForm({ ...form, suma: e.target.value })}
                            />
                          </label>
                          <label>
                            Data
                            <input
                              type="date"
                              value={form.data}
                              onChange={(e) => setForm({ ...form, data: e.target.value })}
                            />
                          </label>
                          <label>
                            Furnizor (opțional)
                            <input
                              value={form.furnizor}
                              onChange={(e) => setForm({ ...form, furnizor: e.target.value })}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={!formValid}
                            onClick={() => adaugaCheltuiala(r.proiect)}
                          >
                            Adaugă cheltuială
                          </button>
                          <label className="din-xml">
                            Din XML e-Factura
                            <input
                              type="file"
                              accept=".xml,application/xml,text/xml"
                              onChange={(e) => {
                                const fisier = e.target.files?.[0];
                                if (fisier) preCompleteazaDinXml(fisier);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {xmlPrimit && <span className="eticheta">XML e-Factura atașat ✓</span>}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {facturi !== null && cheltuieli !== null && randuri.length === 0 && (
              <tr>
                <td colSpan={5}>
                  Niciun proiect încă. Pune un nume de proiect pe o factură la emitere sau adaugă o
                  cheltuială — proiectul apare singur.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
