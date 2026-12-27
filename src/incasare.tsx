import { useState } from 'preact/hooks';
import { pozaDovada } from './dovada';
import { Fereastra } from './fereastra';
import { acoperire, estePlatit, fmtSuma, fractieRamasa, incasariDin, optiuniPlata, restOptiuni, type Suma } from './format';
import { MONEDE, SIMBOL } from './monede';
import { saveRezervare, useStore } from './store';
import { Field } from './ui';
import type { ExtraPlata, Incasat, Moneda, Rezervare } from './types';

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
    <label class={props.galerie ? props.clasa : `${props.clasa} doar-telefon`}>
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
 * Fereastra „Altă sumă": o plată de orice valoare și monedă, în mână sau pe Revolut (cu dovada). Pentru plăți împărțite
 * (unul cash, altul Revolut) și parțiale (a plătit 200 din 220). Arată cât acoperă din preț și cât rămâne.
 */
function AltaSuma(props: { r: Rezervare; onClose: () => void; onPlata: (x: Incasat) => void }) {
  const { leiPeEuroClient, cursuri } = useStore().setari;
  const { plata } = props.r;
  const rest = restOptiuni(plata, leiPeEuroClient);
  const [moneda, setMoneda] = useState<Moneda>(rest[0]?.moneda ?? plata.moneda);
  const [text, setText] = useState(() => String(rest[0]?.suma ?? ''));
  const suma = Number(text.replace(',', '.'));
  const valida = Number.isFinite(suma) && suma > 0;
  const cat = valida ? acoperire(plata, { suma, moneda }, leiPeEuroClient, cursuri) : undefined;
  const ramas = cat === undefined ? undefined : Math.max(0, fractieRamasa(plata) - cat);
  const optiuni = optiuniPlata(plata, leiPeEuroClient);

  const platit = (revolut?: boolean, dovada?: string): Incasat => ({ suma, moneda, ...(revolut ? { revolut: true, dovada } : {}), acopera: cat ?? 0 });
  const cash = () => {
    props.onPlata(platit());
    props.onClose();
  };
  const revolut = (dovada: string) => {
    props.onPlata(platit(true, dovada));
    props.onClose();
  };

  function schimbaMoneda(m: Moneda) {
    setMoneda(m);
    const o = rest.find((x) => x.moneda === m);
    if (o) setText(String(o.suma));
  }

  return (
    <Fereastra titlu="Altă sumă" onClose={props.onClose}>
      <Field label="Suma primită">
        <input type="number" inputMode="decimal" min={0} step="any" value={text} onInput={(e) => setText(e.currentTarget.value)} />
      </Field>
      <Field label="Moneda">
        <select value={moneda} onChange={(e) => schimbaMoneda(e.currentTarget.value as Moneda)}>
          {MONEDE.map((m) => (
            <option key={m} value={m}>
              {SIMBOL[m]}
            </option>
          ))}
        </select>
      </Field>
      {valida && cat !== undefined && (
        <p class="muted">
          Acoperă {Math.round(cat * 100)}% din preț
          {ramas !== undefined && ramas > 0.005
            ? `; rămâne ${optiuni.map((o) => fmtSuma(Math.round(o.suma * ramas * 100) / 100, o.moneda)).join(' sau ')}.`
            : '; nu mai rămâne nimic de plătit.'}
        </p>
      )}
      {valida && cat === undefined && (
        <p class="aviz">
          {plata.suma ? `Nu știu cursul pentru ${SIMBOL[moneda]}: plata nu poate fi scăzută din preț. Setează cursul în Setări → Curs valutar sau trece restul ca datorie.` : 'Rezervarea nu are un preț, deci nu se poate calcula restul.'}
        </p>
      )}
      <div class="row">
        <button class="grow incaseaza" disabled={!valida} onClick={cash}>
          💵 În mână
        </button>
      </div>
      <p class="muted">Sau pe Revolut, cu dovada plății:</p>
      <div class="row">
        <AlegePoza clasa={`btn grow${valida ? '' : ' dezactivat'}`} text="📷 Cameră" onPoza={(d) => valida && revolut(d)} />
        <AlegePoza clasa={`btn grow${valida ? '' : ' dezactivat'}`} text="🖼 Galerie" galerie onPoza={(d) => valida && revolut(d)} />
      </div>
    </Fereastra>
  );
}

/**
 * Plățile unei rezervări: câte una sau mai multe (în mână sau pe Revolut, parțiale, în monede diferite), ce a mai rămas,
 * și cum se încheie: încasat tot sau „rămâne datorie la firmă". Restanțele (sume extra peste preț) au butoane separate, ca să nu se piardă.
 */
export function Incasare({ r }: { r: Rezervare }) {
  const { plata } = r;
  const { leiPeEuroClient } = useStore().setari;
  const [altaSuma, setAltaSuma] = useState(false);
  const [anuleaza, setAnuleaza] = useState(false);

  const plati = incasariDin(plata);
  const salveaza = (incasari: Incasat[], datorie = plata.datorie) =>
    saveRezervare({ ...r, plata: { ...plata, incasat: undefined, incasari: incasari.length ? incasari : undefined, datorie } });
  const adauga = (x: Incasat) => salveaza([...plati, x]);
  const schimba = (i: number, x: Incasat | undefined) =>
    // O plată schimbată sau scoasă anulează datoria: restul nu mai e același.
    salveaza(x ? plati.map((y, j) => (j === i ? x : y)) : plati.filter((_, j) => j !== i), undefined);
  const schimbaExtra = (i: number, f: (x: ExtraPlata) => ExtraPlata | undefined) =>
    saveRezervare({
      ...r,
      plata: { ...plata, extra: (plata.extra ?? []).flatMap((x, j) => (j === i ? (f(x) ? [f(x)!] : []) : [x])) },
    });

  const deschisa = plata.stare !== 'achitat' && !estePlatit(plata);
  const fr = fractieRamasa(plata);
  const optiuni = deschisa ? restOptiuni(plata, leiPeEuroClient).filter((o) => o.suma > 0) : [];
  const partial = plati.length > 0;
  const acopera = (o: Suma) => (partial ? fr : 1) * (o.suma > 0 ? 1 : 0);

  return (
    <>
      {plata.stare !== 'achitat' &&
        plati.map((x, i) => (
          <div class="actiuni" key={`${i}${x.suma}${x.moneda}`}>
            <Platit
              x={x}
              eticheta={x.acopera !== undefined && x.acopera < 0.995 ? `Încasat (${Math.round(x.acopera * 100)}% din preț)` : 'Încasat'}
              onSchimba={(nou) => schimba(i, nou)}
            />
          </div>
        ))}
      {plata.anulata && (
        <div class="actiuni">
          <span class="pill achitat">{plata.anulata.motiv === 'platit_altfel' ? 'Plată anulată: plătit în alt mod' : 'Plată anulată: nu datorează nimic'}</span>
          <button onClick={() => saveRezervare({ ...r, plata: { ...plata, anulata: undefined } })}>Reia plata</button>
        </div>
      )}
      {plata.datorie && (
        <div class="actiuni">
          <span class="pill de-incasat">Datorie la firmă: {fmtSuma(plata.datorie.suma, plata.datorie.moneda)}</span>
          <button onClick={() => salveaza(plati, undefined)}>Anulează datoria</button>
        </div>
      )}
      {optiuni.length > 0 && (
        <div class="actiuni">
          {optiuni.map((o) => (
            <button key={`${o.suma}${o.moneda}`} class="incaseaza" onClick={() => adauga({ ...o, acopera: acopera(o) })}>
              Am încasat {partial ? 'restul ' : ''}{fmtSuma(o.suma, o.moneda)}
            </button>
          ))}
          <ButonRevolut variante={optiuni.map((o) => ({ ...o, acopera: acopera(o) }))} onPlata={adauga} />
          <button onClick={() => setAltaSuma(true)}>Altă sumă…</button>
          <button onClick={() => setAnuleaza(true)}>Anulează plata</button>
          {partial && (
            <button
              onClick={() => {
                const o = optiuni.find((x) => x.moneda === plati[plati.length - 1].moneda) ?? optiuni[0];
                if (confirm(`Rămâne datorie la firmă ${fmtSuma(o.suma, o.moneda)}? Nu mai apare ca de încasat.`)) {
                  salveaza(plati, { suma: o.suma, moneda: o.moneda });
                }
              }}
            >
              Rămâne datorie
            </button>
          )}
        </div>
      )}
      {anuleaza && (
        <Fereastra titlu="Anulează plata" onClose={() => setAnuleaza(false)}>
          <p class="muted">Rezervarea nu mai apare ca de încasat. Plățile deja trecute rămân.</p>
          {([['nu_datoreaza', 'Nu trebuia să plătească (greșeala dispecerului)'], ['platit_altfel', 'A plătit între timp în alt mod']] as const).map(([motiv, text]) => (
            <button
              key={motiv}
              class="btn"
              onClick={() => {
                saveRezervare({ ...r, plata: { ...plata, anulata: { motiv } } });
                setAnuleaza(false);
              }}
            >
              {text}
            </button>
          ))}
        </Fereastra>
      )}
      {altaSuma && <AltaSuma r={r} onClose={() => setAltaSuma(false)} onPlata={adauga} />}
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
