import { fmtData, fmtSuma, fmtSumaBilet, incasat, textBani, textCheltuieli, titluCursa } from '../format';
import type { AnalizaCursa } from '../decontcursa';
import type { Rezervare } from '../types';

const tara = (r: Rezervare) => [r.zbor, r.directie === 'retur' ? r.lasare : r.preluare].filter(Boolean).join(' · ');

function Linie(props: { nume: string; suma: string; slab?: boolean }) {
  return (
    <div class={props.slab ? 'bon-rand slab' : 'bon-rand'}>
      <span>{props.nume}</span>
      <span>{props.suma}</span>
    </div>
  );
}

/**
 * Lista pentru verificarea decontului cu persoana din firmă, cursă cu cursă: doar ce ai încasat în mână și ce ai cheltuit
 * (parcare, spălătorie, alte cheltuieli). Fără suma cursei și fără partea ta.
 */
export function DefalcareDecont({ analize, rezervari }: { analize: AnalizaCursa[]; rezervari: Rezervare[] }) {
  const ordine = [...analize].sort((a, b) => a.cursa.data.localeCompare(b.cursa.data));
  return (
    <div class="bon defalcare">
      <div class="bon-rand titlu">
        <span>Defalcare pe curse</span>
        <span>{ordine.length}</span>
      </div>
      <p class="muted">Doar ce ai încasat în mână și cheltuielile trecute, la fiecare cursă din decont.</p>
      {ordine.map((a) => {
        const rez = rezervari.filter((r) => r.cursaId === a.cursa.id);
        const cuBani = rez.filter((r) => textBani(incasat([r])) !== '—');
        const cheltuieli = [...a.bilete, ...a.cheltuieli];
        const goala = textBani(a.incasat) === '—' && cheltuieli.length === 0 && a.spalari.nr === 0;
        return (
          <section key={a.cursa.id} class="defalcare-cursa">
            <hr />
            <div class="bon-rand titlu">
              <span>
                {titluCursa(a.cursa)} · {fmtData(a.cursa.data)}
              </span>
            </div>
            {goala && <p class="muted">Nimic încasat și nicio cheltuială.</p>}
            {textBani(a.incasat) !== '—' && (
              <>
                <Linie nume="Încasat" suma={textBani(a.incasat)} />
                {cuBani.map((r) => (
                  <Linie key={r.id} slab nume={`${r.pasageri} pers.${tara(r) ? ` · ${tara(r)}` : ''}`} suma={textBani(incasat([r]))} />
                ))}
              </>
            )}
            {a.bilete.length > 0 && (
              <>
                <Linie nume="Parcare" suma={textCheltuieli(a.bilete)} />
                {a.bilete.map((b) => (
                  <Linie key={b.id} slab nume={`Bilet${b.numar ? ` ${b.numar}` : ''}${b.intrare ? ` · ${b.intrare.slice(11, 16)}${b.iesire ? `–${b.iesire.slice(11, 16)}` : ''}` : ''}`} suma={b.suma ? fmtSumaBilet(b.suma, b.moneda) : 'sumă necitită'} />
                ))}
              </>
            )}
            {a.spalari.nr > 0 && <Linie nume={`Spălătorie (${a.spalari.nr} ${a.spalari.nr === 1 ? 'spălare' : 'spălări'})`} suma={fmtSuma(a.spalari.suma, 'RON')} />}
            {a.cheltuieli.length > 0 && (
              <>
                <Linie nume="Alte cheltuieli" suma={textCheltuieli(a.cheltuieli)} />
                {a.cheltuieli.map((x) => (
                  <Linie key={x.id} slab nume={x.descriere || 'fără descriere'} suma={fmtSumaBilet(x.suma, x.moneda)} />
                ))}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
