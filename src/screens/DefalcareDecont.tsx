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

function Linie(props: { nume: string; suma?: string; slab?: boolean; actiune?: { text: string; onClick: () => void } }) {
  return (
    <div class={props.slab ? 'bon-rand slab' : 'bon-rand'}>
      <span>
        {props.nume}
        {props.actiune && (
          <>
            {' '}
            <button class="link" onClick={props.actiune.onClick}>
              {props.actiune.text}
            </button>
          </>
        )}
      </span>
      <span>{props.suma}</span>
    </div>
  );
}

/** Cum s-a plătit o sumă: în mână sau pe Revolut (cu dovada, dacă există). */
const modPlata = (x: Incasat) => (x.revolut ? 'Revolut' : 'În mână');

/** Rezervările cu plata desemnată la mașină (de încasat de șofer), plătite oricum: în mână, pe Revolut, datorie, anulate sau încă neîncasate. */
const laMasina = (r: Rezervare) => r.plata.stare === 'de_incasat' || incasariDin(r.plata).length > 0 || (r.plata.extra ?? []).length > 0;

/**
 * Lista pentru verificarea decontului cu persoana din firmă, cursă cu cursă: tot ce a fost desemnat cu plata la mașină (și cum s-a plătit,
 * inclusiv Revolut cu dovada) și cheltuielile trecute, cu sumele în lei. Fără suma cursei și fără partea ta.
 */
export function DefalcareDecont({ analize, rezervari, cursuri }: { analize: AnalizaCursa[]; rezervari: Rezervare[]; cursuri: Cursuri }) {
  const [dovada, setDovada] = useState<{ titlu: string; src: string }>();
  const ordine = [...analize].sort((a, b) => a.cursa.data.localeCompare(b.cursa.data));
  return (
    <div class="bon defalcare">
      <div class="bon-rand titlu">
        <span>Defalcare pe curse</span>
        <span>{ordine.length}</span>
      </div>
      <p class="muted">Tot ce a fost desemnat cu plata la mașină (și cum s-a plătit) și cheltuielile trecute, la fiecare cursă din decont. Sumele sunt în lei.</p>
      {ordine.map((a) => {
        const plati = rezervari.filter((r) => r.cursaId === a.cursa.id && laMasina(r));
        const parcare = a.bilete.map((b) => ({ b, ...inLei(b.suma, b.moneda, cursuri) }));
        const alte = a.cheltuieli.map((x) => ({ x, ...inLei(x.suma, x.moneda, cursuri) }));
        const goala = plati.length === 0 && parcare.length === 0 && alte.length === 0 && a.spalari.nr === 0;
                return (
          <section key={a.cursa.id} class="defalcare-cursa">
            <hr />
            <div class="bon-rand titlu">
              <span>
                {titluCursa(a.cursa)} · {fmtData(a.cursa.data)}
              </span>
            </div>
            {goala && <p class="muted">Nimic desemnat la mașină și nicio cheltuială.</p>}
            {plati.length > 0 && (
              <>
                <Linie nume="Încasat în mână" suma={textBani(a.incasat)} />
                {plati.map((r) => {
                  const p = r.plata;
                  const pret = p.suma ? fmtSuma(p.suma, p.moneda) : 'fără preț';
                  const incasari = incasariDin(p);
                  const extra = (p.extra ?? []).flatMap((e) => (e.incasat ? [{ e, x: e.incasat }] : []));
                  const maiAre = p.stare === 'de_incasat' && !p.datorie && !p.anulata && !incasari.length && !extra.length;
                  return (
                    <div key={r.id} class="defalcare-rez">
                      <Linie nume={persoana(r)} suma={pret} slab />
                      {incasari.map((x, i) => (
                        <Linie
                          key={i}
                          slab
                          nume={`   ${modPlata(x)}`}
                          suma={fmtSuma(x.suma, x.moneda)}
                          actiune={x.revolut && x.dovada ? { text: 'vezi dovada', onClick: () => setDovada({ titlu: `${persoana(r)} · ${fmtSuma(x.suma, x.moneda)}`, src: x.dovada! }) } : undefined}
                        />
                      ))}
                      {revolutFaraDovada(incasari) && <Linie slab nume="   ⚠ Revolut fără dovadă salvată" />}
                      {extra.map(({ e, x }, i) => (
                        <Linie
                          key={`e${i}`}
                          slab
                          nume={`   Extra${e.nota ? ` (${e.nota})` : ''} · ${modPlata(x)}`}
                          suma={fmtSuma(x.suma, x.moneda)}
                          actiune={x.revolut && x.dovada ? { text: 'vezi dovada', onClick: () => setDovada({ titlu: `${persoana(r)} · extra`, src: x.dovada! }) } : undefined}
                        />
                      ))}
                      {p.datorie && <Linie slab nume="   Rămas datorie la firmă" suma={fmtSuma(p.datorie.suma, p.datorie.moneda)} />}
                      {p.anulata && <Linie slab nume={`   Plată anulată (${p.anulata.motiv === 'nu_datoreaza' ? 'nu datorează' : 'plătit în alt mod'})`} />}
                      {maiAre && <Linie slab nume="   ⚠ Neîncasat încă" />}
                    </div>
                  );
                })}
              </>
            )}
            {parcare.length > 0 && (
              <>
                <Linie nume="Parcare" suma={lei(parcare.reduce((t, x) => t + x.ron, 0))} />
                {parcare.map(({ b, text }) => (
                  <Linie key={b.id} slab nume={`Bilet${b.numar ? ` ${b.numar}` : ''}${b.intrare ? ` · ${b.intrare.slice(11, 16)}${b.iesire ? `–${b.iesire.slice(11, 16)}` : ''}` : ''}`} suma={text} />
                ))}
              </>
            )}
            {a.spalari.nr > 0 && <Linie nume={`Spălătorie (${a.spalari.nr} ${a.spalari.nr === 1 ? 'spălare' : 'spălări'})`} suma={fmtSuma(a.spalari.suma, 'RON')} />}
            {alte.length > 0 && (
              <>
                <Linie nume="Alte cheltuieli" suma={lei(alte.reduce((t, x) => t + x.ron, 0))} />
                {alte.map(({ x, text }) => (
                  <Linie key={x.id} slab nume={x.descriere || 'fără descriere'} suma={text} />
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

const revolutFaraDovada = (incasari: Incasat[]) => incasari.some((x) => x.revolut && !x.dovada);
