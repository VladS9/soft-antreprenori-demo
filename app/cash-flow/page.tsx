'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { FacturaEmisa } from '../../lib/types';
import { esteRestanta, peLuni, totaluri } from '../../lib/cash-flow';

function azi(): string {
  return new Date().toISOString().slice(0, 10);
}

function lunaTrecuta(): string {
  const acum = new Date();
  const d = new Date(acum.getFullYear(), acum.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function CashFlow() {
  const [facturi, setFacturi] = useState<FacturaEmisa[] | null>(null);
  const [eroare, setEroare] = useState<string | null>(null);
  const [lunaPachet, setLunaPachet] = useState(lunaTrecuta());
  const [spvInfo, setSpvInfo] = useState<{ configurat: boolean; autorizat: boolean } | null>(null);
  const [mesajSpv, setMesajSpv] = useState<string | null>(null);

  async function incarca() {
    try {
      const r = await fetch('/api/facturi');
      const body = await r.json();
      if (!r.ok) {
        setEroare(body.eroare);
        return;
      }
      setEroare(null);
      setFacturi(body.facturi);
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    incarca();
  }, []);

  useEffect(() => {
    fetch('/api/spv/config')
      .then((r) => r.json())
      .then((body) => setSpvInfo(body))
      .catch(() => {});
    const parametri = new URLSearchParams(window.location.search);
    const stare = parametri.get('spv');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stare === 'conectat') setMesajSpv('Conectat la SPV. Poți trimite facturile.');
    if (stare === 'eroare') setMesajSpv('Conectarea la SPV a eșuat. Încearcă din nou.');
    if (stare) window.history.replaceState(null, '', '/cash-flow');
  }, []);

  async function marcheaza(id: string, dataIncasarii: string | null) {
    try {
      const r = await fetch('/api/facturi', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, dataIncasarii }),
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

  async function descarcaPachet() {
    try {
      const r = await fetch(`/api/pachet-contabil?luna=${lunaPachet}`);
      if (!r.ok) {
        setEroare((await r.json()).eroare);
        return;
      }
      setEroare(null);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pachet-contabil-${lunaPachet}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function trimiteSpv(id: string) {
    try {
      const r = await fetch('/api/spv/trimite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) setEroare((await r.json()).eroare);
      else setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  async function verificaSpv(id: string) {
    try {
      const r = await fetch(`/api/spv/stare?id=${id}`);
      if (!r.ok) setEroare((await r.json()).eroare);
      else setEroare(null);
      await incarca();
    } catch {
      setEroare('Nu s-a putut contacta serverul. Încearcă din nou.');
    }
  }

  const t = totaluri(facturi ?? []);
  const luni = peLuni(facturi ?? []);
  const maxim = Math.max(...luni.map((l) => l.emis), 1);
  const dataAzi = azi();

  return (
    <main className="container">
      <header className="antet">
        <h1>Cash-flow</h1>
        <p className="descriere">
          Ce ai emis, ce ai încasat și ce mai ai de încasat. Marchează încasările pe măsură ce
          intră banii. <Link href="/">← Înapoi la emitere</Link>
          {' '}· <Link href="/proiecte">Proiecte →</Link> · <Link href="/stocuri">Stocuri</Link>
        </p>
      </header>

      {eroare && <p className="avertisment">{eroare}</p>}

      {mesajSpv && <p className="avertisment">{mesajSpv}</p>}
      {spvInfo?.configurat && !spvInfo.autorizat && (
        <p className="avertisment">
          SPV e configurat, dar neconectat. <a href="/api/spv/autorizeaza">Conectează-te la SPV</a>
        </p>
      )}

      <div className="cifre-cash">
        <div className="cifra">
          <span className="eticheta">Total emis</span>
          <strong>{t.emis.toFixed(2)} RON</strong>
        </div>
        <div className="cifra">
          <span className="eticheta">Încasat</span>
          <strong>{t.incasat.toFixed(2)} RON</strong>
        </div>
        <div className="cifra">
          <span className="eticheta">De încasat</span>
          <strong>{t.deIncasat.toFixed(2)} RON</strong>
        </div>
      </div>

      <div className="pachet-contabil">
        <span className="eticheta">Pachetul pentru contabil</span>
        <input
          type="month"
          aria-label="Luna pachetului"
          value={lunaPachet}
          onChange={(e) => setLunaPachet(e.target.value)}
        />
        <button type="button" onClick={descarcaPachet} disabled={!lunaPachet}>
          Descarcă pachetul pentru contabil (Saga)
        </button>
      </div>

      {luni.length > 0 && (
        <div className="grafic-luni" role="img" aria-label="Grafic pe luni: emis și încasat">
          {luni.map((l) => (
            <div key={l.luna} className="coloana-luna">
              <div className="bare">
                <div
                  className="bara"
                  style={{ height: `${(l.emis / maxim) * 100}%` }}
                  title={`Emis: ${l.emis.toFixed(2)} RON`}
                />
                <div
                  className="bara incasata"
                  style={{ height: `${(l.incasat / maxim) * 100}%` }}
                  title={`Încasat: ${l.incasat.toFixed(2)} RON`}
                />
              </div>
              <span className="eticheta-luna">{l.luna}</span>
            </div>
          ))}
        </div>
      )}

      <div className="tabel-scroll">
        <table className="tabel-facturi">
          <thead>
            <tr>
              <th>Factură</th>
              <th>Client</th>
              <th>Emisă</th>
              <th>Scadență</th>
              <th className="num">Total</th>
              <th>Status</th>
              <th>SPV</th>
            </tr>
          </thead>
          <tbody>
            {(facturi ?? []).map((f) => {
              const restanta = esteRestanta(f, dataAzi);
              return (
                <tr key={f.id}>
                  <td>{f.serie ? `${f.serie}-${f.numar}` : f.numar}</td>
                  <td>{f.client.nume}</td>
                  <td>{f.dataEmitere}</td>
                  <td className={restanta ? 'celula-rosu' : undefined}>
                    {f.dataScadenta ?? '—'}
                    {restanta && ' (depășită)'}
                  </td>
                  <td className="num">{f.total.toFixed(2)}</td>
                  <td>
                    {f.dataIncasarii ? (
                      <>
                        Încasată {f.dataIncasarii}{' '}
                        <button type="button" onClick={() => marcheaza(f.id, null)}>
                          Anulează
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => marcheaza(f.id, dataAzi)}>
                        Marchează încasată
                      </button>
                    )}
                  </td>
                  <td>
                    {f.spv.stare === 'trimisa' && <span className="spv-ok">✓ Trimisă</span>}
                    {f.spv.stare === 'in_curs' && (
                      <>
                        ⏳ În prelucrare{' '}
                        <button type="button" onClick={() => verificaSpv(f.id)}>
                          Verifică
                        </button>
                      </>
                    )}
                    {f.spv.stare === 'eroare' && (
                      <>
                        <span className="spv-eroare" title={f.spv.mesaj ?? undefined}>
                          ✗ Eroare
                        </span>{' '}
                        <button type="button" onClick={() => trimiteSpv(f.id)}>
                          Reîncearcă
                        </button>
                      </>
                    )}
                    {f.spv.stare === 'netrimisa' && (
                      <button
                        type="button"
                        disabled={!spvInfo?.configurat || !spvInfo?.autorizat}
                        title={
                          !spvInfo?.configurat
                            ? 'SPV neconfigurat — vezi docs/ghid-spv.md'
                            : !spvInfo?.autorizat
                              ? 'Conectează-te întâi la SPV (linkul de mai sus)'
                              : undefined
                        }
                        onClick={() => trimiteSpv(f.id)}
                      >
                        Trimite în SPV
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {facturi !== null && facturi.length === 0 && (
              <tr>
                <td colSpan={7}>Nicio factură emisă încă. Emite prima de pe pagina principală.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
