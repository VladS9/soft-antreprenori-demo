'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import type { MiscareStoc, Produs } from '../../lib/types';
import { stareStoc, stocuriCurente } from '../../lib/stocuri';

function azi(): string {
  return new Date().toISOString().slice(0, 10);
}

const COTE = [21, 11, 0];

interface FormProdus {
  nume: string;
  cod: string;
  pretUnitar: string;
  cotaTVA: number;
  pragAlerta: string;
  contVanzare: string;
}

const PRODUS_GOL: FormProdus = { nume: '', cod: '', pretUnitar: '', cotaTVA: 21, pragAlerta: '', contVanzare: '' };

interface FormMiscare {
  tip: 'intrare' | 'iesire';
  cantitate: string;
  data: string;
  motiv: string;
}

export default function Stocuri() {
  const [produse, setProduse] = useState<Produs[] | null>(null);
  const [miscari, setMiscari] = useState<MiscareStoc[] | null>(null);
  const [eroare, setEroare] = useState<string | null>(null);
  const [deschis, setDeschis] = useState<string | null>(null);
  const [formProdus, setFormProdus] = useState<FormProdus>(PRODUS_GOL);
  const [formMiscare, setFormMiscare] = useState<FormMiscare>({
    tip: 'intrare',
    cantitate: '',
    data: azi(),
    motiv: 'Recepție marfă',
  });

  async function incarca() {
    try {
      const [rp, rm] = await Promise.all([fetch('/api/produse'), fetch('/api/miscari-stoc')]);
      const bp = await rp.json();
      const bm = await rm.json();
      if (!rp.ok) {
        setEroare(bp.eroare);
        return;
      }
      if (!rm.ok) {
        setEroare(bm.eroare);
        return;
      }
      setEroare(null);
      setProduse(bp.produse);
      setMiscari(bm.miscari);
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    incarca();
  }, []);

  async function adaugaProdus() {
    try {
      const r = await fetch('/api/produse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nume: formProdus.nume.trim(),
          cod: formProdus.cod.trim() || null,
          pretUnitar: Number(formProdus.pretUnitar),
          cotaTVA: formProdus.cotaTVA,
          pragAlerta: formProdus.pragAlerta === '' ? null : Number(formProdus.pragAlerta),
          contVanzare: formProdus.contVanzare.trim() || null,
        }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setFormProdus(PRODUS_GOL);
      setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function stergeProdus(id: string) {
    try {
      const r = await fetch('/api/produse', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function adaugaMiscare(produsId: string) {
    try {
      const r = await fetch('/api/miscari-stoc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          produsId,
          tip: formMiscare.tip,
          cantitate: Number(formMiscare.cantitate),
          data: formMiscare.data,
          motiv: formMiscare.motiv.trim(),
        }),
      });
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setFormMiscare({ tip: 'intrare', cantitate: '', data: azi(), motiv: 'Recepție marfă' });
      setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  const stocuri = stocuriCurente(miscari ?? []);
  const produsValid =
    formProdus.nume.trim() !== '' && formProdus.pretUnitar !== '' && Number(formProdus.pretUnitar) >= 0;
  const miscareValida = Number(formMiscare.cantitate) > 0 && formMiscare.motiv.trim() !== '' && formMiscare.data !== '';

  return (
    <main className="container">
      <header className="antet">
        <h1>Stocuri</h1>
        <p className="descriere">
          Catalogul produselor și mișcările de stoc. Emiterea unei facturi cu produse pe linii
          scade stocul automat. <Link href="/">← Emitere</Link> ·{' '}
          <Link href="/cash-flow">Cash-flow</Link> · <Link href="/proiecte">Proiecte</Link>
        </p>
      </header>

      {eroare && <p className="avertisment">{eroare}</p>}

      <div className="form-cheltuiala">
        <label>
          Nume produs
          <input
            value={formProdus.nume}
            onChange={(e) => setFormProdus({ ...formProdus, nume: e.target.value })}
            placeholder="ex: Gresie 60x60"
          />
        </label>
        <label>
          Cod (opțional)
          <input
            value={formProdus.cod}
            onChange={(e) => setFormProdus({ ...formProdus, cod: e.target.value })}
          />
        </label>
        <label>
          Preț unitar
          <input
            type="number"
            step="0.01"
            value={formProdus.pretUnitar}
            onChange={(e) => setFormProdus({ ...formProdus, pretUnitar: e.target.value })}
          />
        </label>
        <label>
          Cotă TVA
          <select
            value={formProdus.cotaTVA}
            onChange={(e) => setFormProdus({ ...formProdus, cotaTVA: Number(e.target.value) })}
          >
            {COTE.map((c) => (
              <option key={c} value={c}>
                {c}%
              </option>
            ))}
          </select>
        </label>
        <label>
          Prag alertă (opțional)
          <input
            type="number"
            step="0.01"
            value={formProdus.pragAlerta}
            onChange={(e) => setFormProdus({ ...formProdus, pragAlerta: e.target.value })}
          />
        </label>
        <label>
          Cont vânzare (opțional)
          <input
            value={formProdus.contVanzare}
            onChange={(e) => setFormProdus({ ...formProdus, contVanzare: e.target.value })}
            placeholder="704 servicii / 707 mărfuri"
            title="Contul de venit din Saga — îl confirmă contabilul"
          />
        </label>
        <button type="button" disabled={!produsValid} onClick={adaugaProdus}>
          Adaugă produs
        </button>
      </div>

      <div className="tabel-scroll">
        <table className="tabel-facturi">
          <thead>
            <tr>
              <th>Produs</th>
              <th>Cod</th>
              <th className="num">Preț</th>
              <th className="num">Stoc</th>
              <th className="num">Prag</th>
              <th>Cont</th>
            </tr>
          </thead>
          <tbody>
            {(produse ?? []).map((p) => {
              const eDeschis = deschis === p.id;
              const stoc = stocuri.get(p.id) ?? 0;
              const stare = stareStoc(p, stoc);
              const miscariProdus = (miscari ?? [])
                .filter((m) => m.produsId === p.id)
                .sort((a, b) => b.data.localeCompare(a.data));
              return (
                <Fragment key={p.id}>
                  <tr>
                    <td>
                      <button
                        type="button"
                        className="expand"
                        aria-expanded={eDeschis}
                        onClick={() => {
                          setDeschis(eDeschis ? null : p.id);
                          setFormMiscare({ tip: 'intrare', cantitate: '', data: azi(), motiv: 'Recepție marfă' });
                        }}
                      >
                        {eDeschis ? '▾' : '▸'} {p.nume}
                      </button>
                    </td>
                    <td>{p.cod ?? '—'}</td>
                    <td className="num">{p.pretUnitar.toFixed(2)}</td>
                    <td
                      className={
                        stare === 'negativ'
                          ? 'num stoc-negativ'
                          : stare === 'sub_prag'
                            ? 'num celula-rosu'
                            : 'num'
                      }
                    >
                      {stoc.toFixed(2)}
                      {stare === 'sub_prag' && ' (sub prag)'}
                      {stare === 'negativ' && ' (negativ!)'}
                    </td>
                    <td className="num">{p.pragAlerta === null ? '—' : p.pragAlerta.toFixed(2)}</td>
                    <td>{p.contVanzare ?? '—'}</td>
                  </tr>
                  {eDeschis && (
                    <tr className="rand-linii">
                      <td colSpan={6}>
                        <h3 className="titlu-detaliu">Mișcări</h3>
                        {miscariProdus.length === 0 ? (
                          <p className="detaliu-gol">Nicio mișcare încă.</p>
                        ) : (
                          <table className="tabel-linii">
                            <thead>
                              <tr>
                                <th>Data</th>
                                <th>Tip</th>
                                <th className="num">Cantitate</th>
                                <th>Motiv</th>
                              </tr>
                            </thead>
                            <tbody>
                              {miscariProdus.map((m) => (
                                <tr key={m.id}>
                                  <td>{m.data}</td>
                                  <td>{m.tip === 'intrare' ? 'Intrare' : 'Ieșire'}</td>
                                  <td className="num">{m.cantitate.toFixed(2)}</td>
                                  <td>{m.motiv}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}

                        <div className="form-cheltuiala">
                          <label>
                            Tip
                            <select
                              value={formMiscare.tip}
                              onChange={(e) =>
                                setFormMiscare({
                                  ...formMiscare,
                                  tip: e.target.value as 'intrare' | 'iesire',
                                  motiv: e.target.value === 'intrare' ? 'Recepție marfă' : 'Corecție',
                                })
                              }
                            >
                              <option value="intrare">Intrare</option>
                              <option value="iesire">Ieșire</option>
                            </select>
                          </label>
                          <label>
                            Cantitate
                            <input
                              type="number"
                              step="0.01"
                              value={formMiscare.cantitate}
                              onChange={(e) => setFormMiscare({ ...formMiscare, cantitate: e.target.value })}
                            />
                          </label>
                          <label>
                            Data
                            <input
                              type="date"
                              value={formMiscare.data}
                              onChange={(e) => setFormMiscare({ ...formMiscare, data: e.target.value })}
                            />
                          </label>
                          <label>
                            Motiv
                            <input
                              value={formMiscare.motiv}
                              onChange={(e) => setFormMiscare({ ...formMiscare, motiv: e.target.value })}
                            />
                          </label>
                          <button type="button" disabled={!miscareValida} onClick={() => adaugaMiscare(p.id)}>
                            Adaugă mișcare
                          </button>
                          <button
                            type="button"
                            disabled={miscariProdus.length > 0}
                            title={
                              miscariProdus.length > 0
                                ? 'Produsul are mișcări — istoricul nu se șterge'
                                : undefined
                            }
                            onClick={() => stergeProdus(p.id)}
                          >
                            Șterge produsul
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {produse !== null && produse.length === 0 && (
              <tr>
                <td colSpan={6}>
                  Niciun produs încă. Adaugă unul mai sus — apoi emiterea facturilor scade singură
                  stocul.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
