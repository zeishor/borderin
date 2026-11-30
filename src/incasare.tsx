import { useState } from 'preact/hooks';
import { pozaDovada } from './dovada';
import { Fereastra } from './fereastra';
import { fmtSuma, optiuniPlata } from './format';
import { saveRezervare, useStore } from './store';
import type { ExtraPlata, Incasat, Rezervare } from './types';

/** Buton care deschide camera (sau galeria) și întoarce poza dovezii. */
function AlegePoza(props: { clasa: string; text: string; galerie?: boolean; onPoza: (dovada: string) => void }) {
  async function ales(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const foto = input.files?.[0];
    input.value = '';
    if (!foto) return;
    try {
      props.onPoza(await pozaDovada(foto));
    } catch {
      alert('Nu am putut citi poza. Încearcă din nou.');
    }
  }
  return (
    <label class={props.clasa}>
      {props.text}
      <input type="file" accept="image/*" capture={props.galerie ? undefined : 'environment'} hidden onChange={ales} />
    </label>
  );
}

/**
 * Butonul „Revolut": o fereastră în care alegi suma (dacă sunt mai multe) și de unde vine dovada,
 * din cameră sau din galerie (captură trimisă de pasager).
 */
function ButonRevolut(props: { variante: Incasat[]; onPlata: (x: Incasat) => void }) {
  const [deschis, setDeschis] = useState(false);
  const [ales, setAles] = useState(0);
  const o = props.variante[ales] ?? props.variante[0];

  function gata(dovada: string) {
    setDeschis(false);
    props.onPlata({ ...o, revolut: true, dovada });
  }

  return (
    <>
      <button class="revolut" onClick={() => setDeschis(true)}>
        Revolut
      </button>
      {deschis && (
        <Fereastra titlu={`Revolut: ${fmtSuma(o.suma, o.moneda)}`} onClose={() => setDeschis(false)}>
          {props.variante.length > 1 && (
            <div class="row">
              {props.variante.map((v, i) => (
                <button key={v.moneda} class={v === o ? 'grow ales' : 'grow'} aria-pressed={v === o} onClick={() => setAles(i)}>
                  {fmtSuma(v.suma, v.moneda)}
                </button>
              ))}
            </div>
          )}
          <p class="muted">Dovada plății:</p>
          <div class="row">
            <AlegePoza clasa="btn grow" text="📷 Cameră" onPoza={gata} />
            <AlegePoza clasa="btn grow" text="🖼 Galerie" galerie onPoza={gata} />
          </div>
        </Fereastra>
      )}
    </>
  );
}

/** O plată deja încasată: în mână sau pe Revolut (cu dovada). */
function Platit(props: { x: Incasat; eticheta: string; onSchimba: (x: Incasat | undefined) => void }) {
  const { x } = props;
  const [vezi, setVezi] = useState(false);
  const suma = fmtSuma(x.suma, x.moneda);

  if (!x.revolut) {
    return (
      <>
        <span class="ok">
          {props.eticheta}: {suma} ✓
        </span>
        <button onClick={() => props.onSchimba(undefined)}>Anulează</button>
      </>
    );
  }
  return (
    <>
      <span class="ok">
        {props.eticheta} pe Revolut: {suma} ✓
      </span>
      <button onClick={() => setVezi(true)}>📷 Dovada</button>
      <button onClick={() => confirm('Anulezi plata pe Revolut? Poza dovezii se șterge.') && props.onSchimba(undefined)}>Anulează</button>
      {vezi && (
        <Fereastra titlu={`Revolut: ${suma}`} onClose={() => setVezi(false)}>
          {x.dovada && <img class="poza dovada" src={x.dovada} alt="Dovada plății pe Revolut" />}
          <div class="row">
            <AlegePoza clasa="btn grow" text="Altă poză" onPoza={(dovada) => props.onSchimba({ ...x, dovada })} />
            <AlegePoza clasa="btn grow" text="Din galerie" galerie onPoza={(dovada) => props.onSchimba({ ...x, dovada })} />
          </div>
        </Fereastra>
      )}
    </>
  );
}

/**
 * Butoane „Am încasat" și „Revolut" (câte unul pe variantă de plată) sau starea încasării, cu anulare.
 * Revolut cere poza dovezii; banii aceia nu sunt la șofer. Restanțele (sume extra peste preț) au butoane separate, evidențiate, ca să nu se piardă.
 */
export function Incasare({ r }: { r: Rezervare }) {
  const { plata } = r;
  const { leiPeEuroClient } = useStore().setari;

  const seteaza = (incasat: Incasat | undefined) => saveRezervare({ ...r, plata: { ...plata, incasat } });
  const schimbaExtra = (i: number, f: (x: ExtraPlata) => ExtraPlata | undefined) =>
    saveRezervare({
      ...r,
      plata: { ...plata, extra: (plata.extra ?? []).flatMap((x, j) => (j === i ? (f(x) ? [f(x)!] : []) : [x])) },
    });

  const optiuni = plata.stare === 'achitat' || plata.incasat ? [] : optiuniPlata(plata, leiPeEuroClient);

  return (
    <>
      {plata.stare !== 'achitat' && plata.incasat && (
        <div class="actiuni">
          <Platit x={plata.incasat} eticheta="Încasat" onSchimba={seteaza} />
        </div>
      )}
      {optiuni.length > 0 && (
        <div class="actiuni">
          {optiuni.map((o) => (
            <button key={`${o.suma}${o.moneda}`} class="incaseaza" onClick={() => seteaza(o)}>
              Am încasat {fmtSuma(o.suma, o.moneda)}
            </button>
          ))}
          <ButonRevolut variante={optiuni} onPlata={seteaza} />
        </div>
      )}
      {(plata.extra ?? []).map((x, i) => {
        const cheie = `${x.suma}${x.moneda}${i}`;
        if (x.incasat) {
          return (
            <div class="actiuni" key={cheie}>
              <Platit
                x={x.incasat}
                eticheta={`Încasat ${x.nota ?? 'extra'}`}
                onSchimba={(incasat) => schimbaExtra(i, (e) => ({ ...e, incasat }))}
              />
            </div>
          );
        }
        const variante = optiuniPlata({ stare: 'de_incasat', suma: x.suma, moneda: x.moneda }, leiPeEuroClient);
        return (
          <div class="actiuni" key={cheie}>
            {variante.map((o) => (
              <button key={o.moneda} class="incaseaza extra" onClick={() => schimbaExtra(i, (e) => ({ ...e, incasat: o }))}>
                ⚠ Am încasat {x.nota ?? 'extra'} {fmtSuma(o.suma, o.moneda)}
              </button>
            ))}
            <ButonRevolut variante={variante} onPlata={(incasat) => schimbaExtra(i, (e) => ({ ...e, incasat }))} />
            <button
              aria-label="Nu e sumă extra"
              title="Nu e sumă extra: scoate"
              onClick={() => confirm(`Scoți ${fmtSuma(x.suma, x.moneda)} (${x.nota ?? 'extra'}) din această rezervare?`) && schimbaExtra(i, () => undefined)}
            >
              ✕
            </button>
          </div>
        );
      })}
    </>
  );
}
