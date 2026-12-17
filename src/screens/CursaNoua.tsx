import { useMemo, useState } from 'preact/hooks';
import { go } from '../router';
import { getState, newId, saveCursa, saveRezervare, useStore } from '../store';
import { consumaTextPartajat } from '../partajat';
import { ButonLipeste } from '../lipeste';
import { azi, fmtData } from '../format';
import { parseMesaje } from '../parser';
import { aplicaPeCursa, rezervareDinExtras } from '../importa';
import { plecarePentruAterizare, textPlecarePentruAterizare } from '../ore';
import { Field, Screen } from '../ui';
import { useCerePret } from '../cerepret';
import { aplicaPret, norm, opririCursa, SURSA_MANUALA } from '../preturi';

export function CursaNoua() {
  const { curse, rezervari: toate, setari } = useStore();
  const [text, setText] = useState(() => consumaTextPartajat() ?? '');
  const [dataManual, setDataManual] = useState<string>();
  const [destinatieManuala, setDestinatieManuala] = useState<string>();
  const [aplicaAterizare, setAplicaAterizare] = useState(false);
  const { element, calculeaza } = useCerePret();

  const rezultat = useMemo(() => parseMesaje(text), [text]);
  const data = dataManual ?? rezultat.data ?? azi();
  const destinatie = destinatieManuala ?? rezultat.destinatie ?? 'Budapesta';
  // Doar retur: plecarea propusă ca să ajungi când aterizează ultimul zbor.
  const dinAterizare = useMemo(
    () => (rezultat.plecare ? undefined : plecarePentruAterizare(rezultat.rezervari.map((e) => ({ directie: e.directie ?? 'dus', ora: e.ora })), setari, destinatie)),
    [rezultat, setari, destinatie],
  );

  async function creeaza() {
    const acum = Date.now();
    const id = newId();
    const rezervari = rezultat.rezervari.map((e) => rezervareDinExtras(id, e));
    let cursa = aplicaPeCursa({ id, creat: acum, modificat: acum, data, destinatie }, rezultat, rezervari, getState().setari);
    if (aplicaAterizare && dinAterizare && !cursa.plecare) cursa = { ...cursa, plecare: dinAterizare.ora };
    cursa = aplicaPret(cursa, await calculeaza(opririCursa(cursa, rezervari)));
    await saveCursa(cursa);
    for (const r of rezervari) await saveRezervare(r);
    go(`/cursa/${id}`);
  }

  // Mesaje noi pentru aceeași zi și destinație intră de obicei în cursa care există deja.
  const existenta = curse.find((c) => c.data === data && norm(c.destinatie) === norm(destinatie));

  async function adaugaLaExistenta() {
    const c = existenta!;
    const ale = toate.filter((r) => r.cursaId === c.id);
    // Același mesaj trimis a doua oară nu se adaugă din nou.
    const noi = rezultat.rezervari
      .filter((e) => !ale.some((x) => x.textOriginal && x.textOriginal === e.textOriginal))
      .map((e) => rezervareDinExtras(c.id, e));
    for (const r of noi) await saveRezervare(r);
    let actualizata = aplicaPeCursa(c, rezultat, [...ale, ...noi], setari);
    if (actualizata.sumaSursa !== SURSA_MANUALA) {
      actualizata = aplicaPret(actualizata, await calculeaza(opririCursa(actualizata, [...ale, ...noi])));
    }
    await saveCursa(actualizata);
    go(`/cursa/${c.id}`);
  }

  return (
    <Screen title="Cursă nouă" backTo="/">
      <ButonLipeste onText={setText} />
      <Field label="Lipește mesajele (unul sau mai multe)">
        <textarea
          rows={10}
          value={text}
          placeholder="Lipește aici mesajele de la dispecer…"
          onInput={(e) => setText(e.currentTarget.value)}
        />
      </Field>
      {text.trim() && (
        <p class="muted">
          Am găsit {rezultat.rezervari.length} rezervări
          {rezultat.plecare ? `, plecare ${rezultat.plecare}` : ''}
          {rezultat.retur ? `, retur ${rezultat.retur}` : ''}.
        </p>
      )}
      {dinAterizare && (
        <div class="card">
          <p>{textPlecarePentruAterizare(dinAterizare)}.</p>
          <button class={aplicaAterizare ? 'incaseaza' : ''} onClick={() => setAplicaAterizare(!aplicaAterizare)}>
            {aplicaAterizare ? `✓ Plecare ${dinAterizare.ora} (apasă ca să renunți)` : `Pune plecarea la ${dinAterizare.ora}`}
          </button>
        </div>
      )}
      <Field label="Data">
        <input type="date" value={data} onInput={(e) => setDataManual(e.currentTarget.value)} />
      </Field>
      <Field label="Destinația">
        <input
          list="destinatii"
          value={destinatie}
          onInput={(e) => setDestinatieManuala(e.currentTarget.value)}
        />
        <datalist id="destinatii">
          <option value="Budapesta" />
          <option value="Arad" />
        </datalist>
      </Field>
      {existenta && rezultat.rezervari.length > 0 && (
        <button class="primary" onClick={adaugaLaExistenta}>
          Adaugă la cursa existentă ({fmtData(existenta.data)}, {existenta.destinatie})
        </button>
      )}
      <button class={existenta && rezultat.rezervari.length > 0 ? '' : 'primary'} onClick={creeaza} disabled={!data}>
        Creează cursă nouă
      </button>
      {element}
    </Screen>
  );
}
