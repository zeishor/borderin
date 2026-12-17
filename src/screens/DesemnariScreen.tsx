import { useMemo, useState } from 'preact/hooks';
import { Acordeon } from '../acordeon';
import { acelasiSofer, adaugaZile, parseLista, unde, type Intrare, type TipIntrare } from '../desemnari';
import { azi, fmtData } from '../format';
import { ButonLipeste } from '../lipeste';
import { deleteDesemnare, saveDesemnare, saveSetari, useStore } from '../store';
import { Field, Screen } from '../ui';

const SECTIUNI: { tip: TipIntrare; titlu: string; semn: string }[] = [
  { tip: 'plecare', titlu: 'Plecări', semn: '🚐' },
  { tip: 'dupa-retur', titlu: 'După retur', semn: '↙' },
  { tip: 'preia', titlu: 'Preiau din / pentru', semn: '🌍' },
  { tip: 'local', titlu: 'Curse locale', semn: '📍' },
  { tip: 'altul', titlu: 'Altele', semn: '•' },
];

const dupaOra = (a: Intrare, b: Intrare) => (a.ora ?? '99:99').localeCompare(b.ora ?? '99:99');

export function DesemnariScreen() {
  const { desemnari, setari } = useStore();
  const [zi, setZi] = useState(azi());
  const [text, setText] = useState('');
  const [dataNoua, setDataNoua] = useState<string>();
  const [deschisa, setDeschisa] = useState<string>();

  const zile = useMemo(() => new Map(desemnari.map((d) => [d.data, parseLista(d.text)])), [desemnari]);
  const intrari = [...(zile.get(zi) ?? [])].sort(dupaOra);
  const salvata = desemnari.find((d) => d.data === zi);
  const eu = setari.numeLista ?? '';
  const ale = intrari.filter((i) => eu && acelasiSofer(i.sofer, eu));
  const salvate = [...desemnari].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 12);

  const previzualizare = useMemo(() => parseLista(text), [text]);
  const dataSalvare = dataNoua ?? zi;
  const existaPeData = desemnari.some((d) => d.data === dataSalvare);

  async function salveaza() {
    if (!previzualizare.length) return;
    await saveDesemnare(dataSalvare, text.trim());
    setZi(dataSalvare);
    setText('');
    setDataNoua(undefined);
  }

  const mesajMasina = (i: Intrare) => (i.masina ? unde(i.masina, zi, i.ora, eu, zile) : undefined);

  return (
    <Screen title="Desemnări" tabs banner>
      <div class="des-zi">
        <button aria-label="Ziua dinainte" onClick={() => setZi(adaugaZile(zi, -1))}>‹</button>
        <div class="des-zi-titlu">
          <strong>{fmtData(zi)}</strong>
          {zi === azi() ? <span class="muted"> azi</span> : <button class="link" onClick={() => setZi(azi())}>azi</button>}
        </div>
        <button aria-label="Ziua următoare" onClick={() => setZi(adaugaZile(zi, 1))}>›</button>
      </div>

      {salvate.length > 0 && (
        <div class="chips des-zile">
          {salvate.map((d) => (
            <button key={d.id} class={d.data === zi ? 'chip activ' : 'chip'} onClick={() => setZi(d.data)}>
              {fmtData(d.data)}
            </button>
          ))}
        </div>
      )}

      <Field label="Eu sunt în listă ca">
        <input
          value={eu}
          placeholder="ex. Bogdan 2"
          onChange={(e) => saveSetari({ ...setari, numeLista: e.currentTarget.value.trim() })}
        />
      </Field>

      {ale.length > 0 && (
        <section class="des-ale">
          <h2 class="day">Rândurile mele</h2>
          {ale.map((i, k) => {
            const m = mesajMasina(i);
            return (
              <div class="card des-eu" key={k}>
                <div class="des-rand">
                  <span class="des-ora">{i.ora ?? '—'}</span>
                  <span class="grow">{descriere(i)}</span>
                  {i.masina && <span class="chip">🚐 {i.masina}</span>}
                  {!i.masina && i.masinaText && <span class="chip">🚐 {i.masinaText}</span>}
                </div>
                {m && <p class={`des-msg ${m.nivel}`}>{m.text}</p>}
              </div>
            );
          })}
        </section>
      )}
      {eu && intrari.length > 0 && ale.length === 0 && <p class="muted">Nu apari în lista din această zi.</p>}

      {intrari.length === 0 && (
        <p class="empty">Nicio listă pentru {fmtData(zi)}. Lipește mai jos lista dispecerului.</p>
      )}
      {SECTIUNI.map((s) => {
        const ale = intrari.filter((i) => i.tip === s.tip);
        if (!ale.length) return null;
        return (
          <section key={s.tip}>
            <h2 class="day">
              {s.semn} {s.titlu} · {ale.length}
            </h2>
            {ale.map((i, k) => {
              const cheie = `${s.tip}${k}`;
              const meu = !!eu && acelasiSofer(i.sofer, eu);
              const m = deschisa === cheie ? mesajMasina(i) : undefined;
              return (
                <div class={meu ? 'card des-rand-card des-eu' : 'card des-rand-card'} key={cheie}>
                  <div class="des-rand">
                    <span class="des-ora">{i.ora ?? '—'}</span>
                    <span class="grow">
                      <strong>{i.sofer}</strong>
                      <span class="muted"> {descriere(i, false)}</span>
                    </span>
                    {i.cod && <span class="chip">{i.cod}</span>}
                    {i.masina ? (
                      <button class="chip" onClick={() => setDeschisa(deschisa === cheie ? undefined : cheie)}>
                        🚐 {i.masina}
                      </button>
                    ) : (
                      i.masinaText && <span class="chip">🚐 {i.masinaText}</span>
                    )}
                  </div>
                  {m && <p class={`des-msg ${m.nivel}`}>{m.text}</p>}
                </div>
              );
            })}
          </section>
        );
      })}

      <Acordeon cheie="desemnari-lipeste" nivel={2} titlu="Lipește lista dispecerului" deschisImplicit={desemnari.length === 0}>
        <ButonLipeste onText={setText} />
        <Field label="Lista (poate fi cea modificată)">
          <textarea rows={6} value={text} placeholder="00:00 TM-Nume 111ZBO, …" onInput={(e) => setText(e.currentTarget.value)} />
        </Field>
        {text.trim() && <p class="muted">Am găsit {previzualizare.length} rânduri.</p>}
        <Field label="Pentru ziua">
          <input type="date" value={dataSalvare} onInput={(e) => setDataNoua(e.currentTarget.value)} />
        </Field>
        <button class="primary" disabled={!previzualizare.length || !dataSalvare} onClick={salveaza}>
          {existaPeData ? `Înlocuiește lista de pe ${fmtData(dataSalvare)}` : `Salvează pe ${fmtData(dataSalvare)}`}
        </button>
        <p class="muted">Lista pentru o zi se scrie în ziua dinainte: cea de azi e pentru mâine.</p>
        {salvata && (
          <button
            onClick={() => {
              if (confirm(`Ștergi lista de pe ${fmtData(salvata.data)}?`)) deleteDesemnare(salvata.id);
            }}
          >
            Șterge lista de pe {fmtData(salvata.data)}
          </button>
        )}
      </Acordeon>
    </Screen>
  );
}

/** Ce face rândul, în cuvinte: „după retur, la Budapesta”, „preia din Belgrad”. */
function descriere(i: Intrare, cuNume = true): string {
  const parti: string[] = [];
  if (i.tip === 'dupa-retur') parti.push(`după retur${i.locatie ? `, la ${i.locatie}` : ''}`);
  else if (i.tip === 'preia') parti.push(`preia${i.locatie ? ` · ${i.locatie}` : ''}`);
  else if (i.tip === 'local') parti.push('cursă locală');
  else if (i.tip === 'plecare' && cuNume) parti.push('plecare');
  if (i.ore.length > 1) parti.push(`(${i.ore.join(' / ')})`);
  const rest = parti.join(' ');
  return cuNume ? `${i.sofer}${rest ? ` · ${rest}` : ''}` : rest;
}
