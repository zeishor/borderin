import { useState } from 'preact/hooks';
import { saveSetari, useStore } from '../store';
import { CursManager } from './CursManager';
import { PreturiManager } from './PreturiManager';
import { MasiniManager } from './MasiniManager';
import { Field, Screen } from '../ui';
import { salveazaTema, TEME, temaAleasa, type Tema } from '../tema';
import { NAVIGATII, navigatieAleasa, salveazaNavigatie, type Navigatie } from '../nav';
import { citesteBackup, descarcaBackup as descarca, importa, trimiteBackup } from '../backup';
import { salveazaTracker, TRACKERE, trackerAles, type Tracker } from '../zbor';
import { MesajeManager } from './MesajeEditor';
import { deblocheaza, ETICHETE, rezumat } from '../kvota';

export function SetariScreen() {
  const { masini, setari } = useStore();
  const [masiniDeschis, setMasiniDeschis] = useState(false);
  const [cursDeschis, setCursDeschis] = useState(false);
  const [mesajeDeschis, setMesajeDeschis] = useState(false);
  const [preturiDeschis, setPreturiDeschis] = useState(false);
  const [tema, setTema] = useState<Tema>(temaAleasa());
  const [nav, setNav] = useState<Navigatie>(navigatieAleasa());
  const [tracker, setTracker] = useState<Tracker>(trackerAles());

  const [mesajBackup, setMesajBackup] = useState('');
  const [, reimprospateaza] = useState(0);

  async function descarcaBackup() {
    await descarca();
    setMesajBackup('Backup descărcat.');
  }

  async function trimite() {
    if (await trimiteBackup()) setMesajBackup('Backup trimis.');
  }

  async function incarcaBackup(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const fisier = input.files?.[0];
    input.value = '';
    if (!fisier) return;
    try {
      const f = citesteBackup(await fisier.text());
      if (!confirm('Adaug datele din backup? Înregistrările cu același id se suprascriu, restul rămân.')) return;
      setMesajBackup(`Importate ${await importa(f)} înregistrări.`);
    } catch (err) {
      setMesajBackup(err instanceof Error ? err.message : 'Importul a eșuat.');
    }
  }

  return (
    <Screen title="Setări" tabs>
      <h2 class="day">Mașini</h2>
      <div class="row">
        <span class="grow muted">
          {masini.length === 0 ? 'Nicio mașină adăugată.' : `${masini.length} ${masini.length === 1 ? 'mașină' : 'mașini'}`}
        </span>
        <button onClick={() => setMasiniDeschis(true)}>🚐 Manager mașini</button>
      </div>
      {masiniDeschis && <MasiniManager onClose={() => setMasiniDeschis(false)} />}

      <h2 class="day">Bani</h2>
      <div class="row">
        <button class="grow" onClick={() => setPreturiDeschis(true)}>
          💰 Prețuri și salariu
        </button>
        <button class="grow" onClick={() => setCursDeschis(true)}>
          💱 Curs valutar
        </button>
      </div>
      {preturiDeschis && <PreturiManager onClose={() => setPreturiDeschis(false)} />}
      {cursDeschis && <CursManager onClose={() => setCursDeschis(false)} />}

      <h2 class="day">Mesaje</h2>
      <div class="row">
        <button class="grow" onClick={() => setMesajeDeschis(true)}>
          💬 Mesaje către pasageri
        </button>
      </div>
      {mesajeDeschis && <MesajeManager onClose={() => setMesajeDeschis(false)} />}

      <h2 class="day">Backup date</h2>
      <p class="muted">Datele stau doar în telefon. Descarcă din când în când un backup și păstrează-l în altă parte.</p>
      <div class="row">
        <button onClick={descarcaBackup}>Descarcă backup</button>
        <button onClick={trimite}>Trimite backup</button>
        <label class="btn">
          Importă backup
          <input type="file" accept="application/json,.json" hidden onChange={incarcaBackup} />
        </label>
      </div>
      {mesajBackup && <p class="muted">{mesajBackup}</p>}

      <h2 class="day">Aspect</h2>
      <Field label="Temă">
        <select
          value={tema}
          onChange={(e) => {
            const t = e.currentTarget.value as Tema;
            setTema(t);
            salveazaTema(t);
          }}
        >
          {TEME.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nume}
            </option>
          ))}
        </select>
      </Field>

      <h2 class="day">Navigație</h2>
      <Field label="Navighează cu">
        <select
          value={nav}
          onChange={(e) => {
            const n = e.currentTarget.value as Navigatie;
            setNav(n);
            salveazaNavigatie(n);
          }}
        >
          {NAVIGATII.map((n) => (
            <option key={n.id} value={n.id}>
              {n.nume}
            </option>
          ))}
        </select>
      </Field>

      <h2 class="day">Urmărire zbor</h2>
      <Field label="Urmărește zborul cu">
        <select
          value={tracker}
          onChange={(e) => {
            const t = e.currentTarget.value as Tracker;
            setTracker(t);
            salveazaTracker(t);
          }}
        >
          {TRACKERE.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nume}
            </option>
          ))}
        </select>
      </Field>
      <p class="muted">Se deschide ca link; dacă aplicația e instalată, telefonul o poate deschide direct pe ea.</p>

      <h2 class="day">Plan de preluare</h2>
      <Field label="Punct de plecare (adresa ta)">
        <input
          value={setari.adresaPornire}
          placeholder="Timisoara, Str. Exemplu 1"
          onChange={(e) => saveSetari({ ...setari, adresaPornire: e.currentTarget.value.trim() })}
        />
      </Field>
      <Field label="Granița (localitatea punctului de trecere)">
        <input value={setari.punctGranita} onChange={(e) => saveSetari({ ...setari, punctGranita: e.currentTarget.value.trim() })} />
      </Field>
      <Field label="Minute la fiecare preluare">
        <input
          type="number"
          min={0}
          value={setari.minutePreluare}
          onInput={(e) => saveSetari({ ...setari, minutePreluare: Number(e.currentTarget.value) || 0 })}
        />
      </Field>
      <Field label="Minute de așteptare la graniță">
        <input
          type="number"
          min={0}
          value={setari.minuteGranita}
          onInput={(e) => saveSetari({ ...setari, minuteGranita: Number(e.currentTarget.value) || 0 })}
        />
      </Field>
      <label class="row">
        <input type="checkbox" style="width:auto;min-height:0" checked={setari.meteoActiv} onChange={(e) => saveSetari({ ...setari, meteoActiv: e.currentTarget.checked })} />
        <span>Ține cont de meteo la durata drumurilor</span>
      </label>
      {setari.meteoActiv && (
        <Field label="Cât de prudent estimezi vremea">
          <select value={String(setari.meteoPrudenta)} onChange={(e) => saveSetari({ ...setari, meteoPrudenta: Number(e.currentTarget.value) })}>
            <option value="0.5">Relaxat (jumătate din încetinire)</option>
            <option value="1">Normal</option>
            <option value="1.5">Foarte prudent (cu 50% mai mult)</option>
          </select>
        </Field>
      )}
      <p class="muted">
        Prognoza vine de la Open-Meteo (gratuit, fără cheie; se trimit doar coordonate și date). La frig cu burniță, ceață sau umezeală se presupune polei,
        iar ninsoarea, ceața și vântul puternic adaugă timp. Sunt estimări prudente, nu măsurători, și se aplică doar porțiunilor viitoare.
      </p>
      <Field label="Cheia TomTom (gratuită, recomandată)">
        <input
          type="password"
          autocomplete="off"
          value={setari.tomtomCheie}
          onChange={(e) => saveSetari({ ...setari, tomtomCheie: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Cheia se ia de pe{' '}
        <a href="https://developer.tomtom.com/" target="_blank" rel="noopener">
          developer.tomtom.com
        </a>
        . Dă adrese mai exacte și durate cu trafic. Dacă o completezi, are prioritate față de openrouteservice. Rămâne pe telefon și
        nu intră în backup; la calcul se trimit doar adresele.
      </p>
      <Field label="Cheia Mapbox (gratuită, 100.000 pe lună)">
        <input
          type="password"
          autocomplete="off"
          value={setari.mapboxCheie ?? ''}
          onChange={(e) => saveSetari({ ...setari, mapboxCheie: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Cheia (token public) se ia de pe{' '}
        <a href="https://account.mapbox.com/" target="_blank" rel="noopener">
          account.mapbox.com
        </a>
        . Face duratele dintre puncte, cu cota cea mai mare; nu caută adrese. Rămâne pe telefon și nu intră în backup; se trimit doar coordonate.
      </p>
      <p class="muted">
        Serviciile lucrează împreună: TomTom caută adresele și dă traficul prezis pe porțiuni, Mapbox face duratele dintre puncte, iar când unul își
        epuizează cota sau dă eroare se trece la următorul.
      </p>
      {rezumat().map((x) => (
        <p class="muted" key={x.furnizor}>
          {ETICHETE[x.furnizor]}: {x.cota ? `${x.folosit.toLocaleString('ro-RO')} din ${x.cota.toLocaleString('ro-RO')} folosite luna aceasta (estimat de aplicație)` : 'fără contor lunar'}
          {x.blocatPana && (
            <>
              {' '}
              · oprit până la {new Date(x.blocatPana).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{' '}
              <button
                onClick={() => {
                  deblocheaza(x.furnizor);
                  reimprospateaza((n) => n + 1);
                }}
              >
                Reîncearcă
              </button>
            </>
          )}
        </p>
      ))}
      <Field label="Cheia openrouteservice (gratuită, alternativă)">
        <input
          type="password"
          autocomplete="off"
          value={setari.orsCheie}
          onChange={(e) => saveSetari({ ...setari, orsCheie: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Cheia se ia de pe{' '}
        <a href="https://account.heigit.org/" target="_blank" rel="noopener">
          account.heigit.org
        </a>
        . Rămâne pe telefon și nu intră în backup. Fără cheie, duratele sunt doar estimate. La calcularea rutei se trimit la
        openrouteservice numai adresele.
      </p>

      <h2 class="day">Cursă „extra”</h2>
      <Field label="Prag (ore, durata totală a cursei)">
        <input
          type="number"
          min={1}
          step={0.5}
          value={setari.pragExtraOre}
          onInput={(e) => saveSetari({ ...setari, pragExtraOre: Number(e.currentTarget.value) || 1 })}
        />
      </Field>
      <Field label="Durata drumului înapoi spre Timișoara (ore)">
        <input
          type="number"
          min={0}
          step={0.5}
          value={setari.drumInapoiOre}
          onInput={(e) => saveSetari({ ...setari, drumInapoiOre: Number(e.currentTarget.value) || 0 })}
        />
      </Field>
      <Field label="Pasagerul ajunge la aeroport cu atâtea ore înainte de zbor">
        <input
          type="number"
          min={0}
          step={0.5}
          value={setari.oreInainteZbor}
          onInput={(e) => saveSetari({ ...setari, oreInainteZbor: Number(e.currentTarget.value) || 0 })}
        />
      </Field>
      <Field label="Ungaria e în urma României cu (ore)">
        <input
          type="number"
          min={0}
          step={1}
          value={setari.diferentaFusOre}
          onInput={(e) => saveSetari({ ...setari, diferentaFusOre: Number(e.currentTarget.value) || 0 })}
        />
      </Field>
      <Field label="Durata drumului Timișoara → aeroport (ore)">
        <input
          type="number"
          min={0}
          step={0.5}
          value={setari.drumDusOre}
          onInput={(e) => saveSetari({ ...setari, drumDusOre: Number(e.currentTarget.value) || 0 })}
        />
      </Field>
      <p class="muted">Plecarea se propune din zbor (zbor + diferența de fus − ore înainte − drum); returul, din ora de preluare. Calculul „extra” se adaugă într-o etapă următoare; setările se păstrează de pe acum.</p>

      <h2 class="day">Despre</h2>
      <p class="muted">
        Rute: © openrouteservice.org (HeiGIT), date © OpenStreetMap. Baza de localități: © GeoNames (geonames.org), licență{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">
          CC BY 4.0
        </a>
        .
      </p>
    </Screen>
  );
}
