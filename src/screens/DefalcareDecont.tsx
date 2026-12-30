import { Fragment, type ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { inRon } from '../curs';
import { fmtData, fmtSuma, fmtSumaBilet, incasariDin, textBani, titluCursa } from '../format';
import { Fereastra } from '../fereastra';
import type { AnalizaCursa } from '../decontcursa';
import type { Cursuri, Incasat, MonedaBilet, Rezervare } from '../types';

const persoana = (r: Rezervare) => `${r.nume || 'fără nume'}${r.pasageri > 1 ? ` (${r.pasageri} pers.)` : ''}`;
const rotunjeste = (x: number) => Math.round(x * 100) / 100;
const lei = (x: number) => fmtSuma(rotunjeste(x), 'RON');

/** O sumă de bilet sau cheltuială în lei, cu suma originală alături dacă e în altă monedă; fără curs rămâne în moneda ei. */
function inLei(suma: number | undefined, moneda: MonedaBilet, cursuri: Cursuri): { text: string; ron: number } {
  if (!suma) return { text: 'sumă necitită', ron: 0 };
  if (moneda === 'RON') return { text: lei(suma), ron: suma };
  const ron = inRon(suma, moneda, cursuri);
  return ron === undefined ? { text: `${fmtSumaBilet(suma, moneda)} (curs lipsă)`, ron: 0 } : { text: `${lei(ron)} (${fmtSumaBilet(suma, moneda)})`, ron };
}

/** Rezervările cu plata desemnată la mașină (de încasat de șofer), plătite oricum: în mână, pe Revolut, datorie, anulate sau încă neîncasate. */
const laMasina = (r: Rezervare) => r.plata.stare === 'de_incasat' || incasariDin(r.plata).length > 0 || (r.plata.extra ?? []).length > 0;

const Pastila = (props: { clasa: string; text: string; onClick?: () => void; titlu?: string }) =>
  props.onClick ? (
    <button class={`df-pastila ${props.clasa}`} title={props.titlu} onClick={props.onClick}>
      {props.text}
    </button>
  ) : (
    <span class={`df-pastila ${props.clasa}`} title={props.titlu}>
      {props.text}
    </span>
  );

/** Un rând: în stânga ce e (nume, detaliu mic dedesubt), în dreapta pastilele cu sumele. */
function Rand(props: { icon?: string; nume: string; detaliu?: string; children?: ComponentChildren }) {
  return (
    <div class="df-rand">
      <div class="df-nume">
        <span>{props.icon ? `${props.icon} ` : ''}{props.nume}</span>
        {props.detaliu && <small>{props.detaliu}</small>}
      </div>
      <div class="df-pastile">{props.children}</div>
    </div>
  );
}

/**
 * Lista pentru verificarea decontului cu persoana din firmă, cursă cu cursă: tot ce a fost desemnat cu plata la mașină (și cum s-a plătit,
 * inclusiv Revolut cu dovada) și cheltuielile trecute, cu sumele în lei. Fără suma cursei și fără partea ta.
 */
export function DefalcareDecont({ analize, rezervari, cursuri }: { analize: AnalizaCursa[]; rezervari: Rezervare[]; cursuri: Cursuri }) {
  const [dovada, setDovada] = useState<{ titlu: string; src: string }>();
  const ordine = [...analize].sort((a, b) => a.cursa.data.localeCompare(b.cursa.data));
  const vezi = (r: Rezervare, x: Incasat, ce = '') => (x.revolut && x.dovada ? () => setDovada({ titlu: `${persoana(r)}${ce} · ${fmtSuma(x.suma, x.moneda)}`, src: x.dovada! }) : undefined);
  const pastilaPlata = (r: Rezervare, x: Incasat, ce = '', cheie?: string | number) => (
    <Pastila
      key={cheie}
      clasa={x.revolut ? 'revolut' : 'mana'}
      text={`${x.revolut ? 'Revolut' : 'În mână'} ${fmtSuma(x.suma, x.moneda)}${x.revolut && x.dovada ? ' · vezi dovada' : ''}`}
      onClick={vezi(r, x, ce)}
      titlu={x.revolut && !x.dovada ? 'Fără dovadă salvată' : undefined}
    />
  );
  return (
    <div class="defalcare">
      <h2 class="day">Defalcare pe curse</h2>
      <p class="muted">Pentru verificare cu decontul: tot ce era de plătit la mașină, cum s-a plătit, și cheltuielile. Sumele sunt în lei.</p>
      {ordine.map((a) => {
        const plati = rezervari.filter((r) => r.cursaId === a.cursa.id && laMasina(r));
        const parcare = a.bilete.map((b) => ({ b, ...inLei(b.suma, b.moneda, cursuri) }));
        const alte = a.cheltuieli.map((x) => ({ x, ...inLei(x.suma, x.moneda, cursuri) }));
        const totalCheltuieli = parcare.reduce((t, x) => t + x.ron, 0) + alte.reduce((t, x) => t + x.ron, 0) + a.spalari.suma;
        const areCheltuieli = parcare.length > 0 || alte.length > 0 || a.spalari.nr > 0;
        return (
          <section key={a.cursa.id} class="df-card">
            <header class="df-cap">
              <strong>{titluCursa(a.cursa)}</strong>
              <span class="muted">{fmtData(a.cursa.data)}</span>
            </header>
            {plati.length === 0 && !areCheltuieli && <p class="muted">Nimic desemnat la mașină și nicio cheltuială.</p>}
            {plati.length > 0 && (
              <>
                <div class="df-eticheta">
                  <span>Încasări</span>
                  {textBani(a.incasat) !== '—' && <Pastila clasa="mana mare" text={`În mână ${textBani(a.incasat)}`} />}
                </div>
                {plati.map((r) => {
                  const p = r.plata;
                  const incasari = incasariDin(p);
                  const extra = (p.extra ?? []).flatMap((e) => (e.incasat ? [{ e, x: e.incasat }] : []));
                  const neincasat = p.stare === 'de_incasat' && !p.datorie && !p.anulata && !incasari.length && !extra.length;
                  return (
                    <Rand key={r.id} nume={persoana(r)} detaliu={p.suma ? `de plătit ${fmtSuma(p.suma, p.moneda)}` : 'fără preț'}>
                      {incasari.map((x, i) => pastilaPlata(r, x, '', i))}
                      {extra.map(({ e, x }, i) => (
                        <Fragment key={`e${i}`}>
                          {pastilaPlata(r, x, ' · extra', `e${i}`)}
                          <Pastila clasa="neutru" text={`extra${e.nota ? `: ${e.nota}` : ''}`} />
                        </Fragment>
                      ))}
                      {p.datorie && <Pastila clasa="neutru" text={`Datorie la firmă ${fmtSuma(p.datorie.suma, p.datorie.moneda)}`} />}
                      {p.anulata && <Pastila clasa="neutru" text={p.anulata.motiv === 'nu_datoreaza' ? 'Anulată: nu datorează' : 'Anulată: plătit altfel'} />}
                      {neincasat && <Pastila clasa="atentie" text="Neîncasat" />}
                    </Rand>
                  );
                })}
              </>
            )}
            {areCheltuieli && (
              <>
                <div class="df-eticheta">
                  <span>Cheltuieli</span>
                  <Pastila clasa="cheltuiala mare" text={lei(totalCheltuieli)} />
                </div>
                {parcare.map(({ b, text }) => (
                  <Rand key={b.id} icon="🅿️" nume={`Parcare${b.numar ? ` ${b.numar}` : ''}`} detaliu={b.intrare ? `${b.intrare.slice(11, 16)}${b.iesire ? ` – ${b.iesire.slice(11, 16)}` : ''}` : undefined}>
                    <Pastila clasa="cheltuiala" text={text} />
                  </Rand>
                ))}
                {a.spalari.nr > 0 && (
                  <Rand icon="🧽" nume="Spălătorie" detaliu={`${a.spalari.nr} ${a.spalari.nr === 1 ? 'spălare' : 'spălări'}`}>
                    <Pastila clasa="cheltuiala" text={fmtSuma(a.spalari.suma, 'RON')} />
                  </Rand>
                )}
                {alte.map(({ x, text }) => (
                  <Rand key={x.id} icon="🧾" nume={x.descriere || 'fără descriere'}>
                    <Pastila clasa="cheltuiala" text={text} />
                  </Rand>
                ))}
              </>
            )}
          </section>
        );
      })}
      {dovada && (
        <Fereastra titlu={dovada.titlu} onClose={() => setDovada(undefined)}>
          <img class="poza dovada" src={dovada.src} alt="Dovada plății pe Revolut" style="max-width:100%" />
        </Fereastra>
      )}
    </div>
  );
}
