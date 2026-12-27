import { go, useRoute } from '../router';
import { useEffect, useState } from 'preact/hooks';
import { useStore } from '../store';
import { ETICHETE_STARE, interval, stari } from '../stare';
import { analizaCursa } from '../decontcursa';
import { areDeIncasat, arePlataIncasata, fmtData, textCheltuieli, textDeIncasat, textIncasat, titluCursa, totalPasageri } from '../format';
import { amanaBackup, trebuieBackup, trimiteBackup } from '../backup';
import { necontactati } from '../contact';
import { Acordeon, numeLuna } from '../acordeon';
import { seteazaTextPartajat } from '../partajat';
import { uita, useRezervariNoi } from '../whatsapp';
import { Screen, useEcranLat } from '../ui';
import { traseu } from '../traseu';

export function ListaCurse() {
  const { curse, rezervari, masini, setari, bilete, deconturi, cheltuieli } = useStore();
  const rutaCurenta = useRoute();
  const lat = useEcranLat();
  const [acum, setAcum] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAcum(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const [ascuns, setAscuns] = useState(false);
  const noi = useRezervariNoi();
  const stare = stari(curse, setari, acum);
  const start = (c: (typeof curse)[number]) => interval(c, setari).start;
  // Întâi ce urmează (în curs și viitoare, cea mai apropiată sus), apoi cursele terminate, cele mai noi sus.
  const active = curse.filter((c) => stare.get(c.id) !== 'terminata').sort((a, b) => start(a) - start(b));
  const terminate = curse.filter((c) => stare.get(c.id) === 'terminata').sort((a, b) => start(b) - start(a));

  const grupe = (lista: typeof curse) => {
    const grupuri: { data: string; curse: typeof curse }[] = [];
    for (const c of lista) {
      const g = grupuri[grupuri.length - 1];
      if (g && g.data === c.data) g.curse.push(c);
      else grupuri.push({ data: c.data, curse: [c] });
    }
    return grupuri;
  };
  /** Pe luni (cele mai noi întâi); în fiecare lună, pe zile. */
  const peLuni = (lista: typeof curse) => {
    const luni: { luna: string; curse: typeof curse }[] = [];
    for (const c of lista) {
      const luna = c.data.slice(0, 7);
      const g = luni[luni.length - 1];
      if (g && g.luna === luna) g.curse.push(c);
      else luni.push({ luna, curse: [c] });
    }
    return luni;
  };
  const ctx = { rezervari, bilete, deconturi, masini, setari, curse, cheltuieli };
  const decontate = terminate.filter((c) => analizaCursa(c, ctx).decontata);
  const nedecontate = terminate.filter((c) => !analizaCursa(c, ctx).decontata);

  // Amintiri: backup vechi și curse terminate care așteaptă decontul.
  const backup = ascuns ? undefined : trebuieBackup(curse.length > 0, acum);
  const deDecontat = terminate.filter((c) => analizaCursa(c, ctx).deDecontat).length;

  const card = (c: (typeof curse)[number]) => {
      const ale = rezervari.filter((r) => r.cursaId === c.id);
      const masina = masini.find((m) => m.id === c.masinaId);
      const st = stare.get(c.id) ?? 'viitoare';
      const an = analizaCursa(c, { rezervari: ale, bilete, deconturi, masini, setari, curse, cheltuieli });
      return (
        <button key={c.id} class={`card trip st-${st}${rutaCurenta === `/cursa/${c.id}` ? ' selectata' : ''}${an.decontata ? ' decontata' : ''}${an.deDecontat ? ' de-decontat' : ''}`} onClick={() => go(`/cursa/${c.id}`)}>
          <span class="trip-cap">
            <strong class="trip-titlu">{titluCursa(c)}</strong>
            <span class={`stare-eticheta st-${st}`}>{ETICHETE_STARE[st]}</span>
          </span>
          <span class="traseu">
            {traseu(c, ale).map((oras, i, t) => (
              <span key={i} class={i === 0 ? 'stop prima' : i === t.length - 1 ? 'stop ultima' : 'stop'}>
                <span class="stop-dot" />
                <span class="stop-nume">{oras}</span>
              </span>
            ))}
          </span>
          {/* Doar chip-uri cu informații: ce lipsește nu se afișează. */}
          <span class="chips">
            {ale.some((r) => r.directie === 'dus') && <span class="chip sens-dus">↗ Dus · {totalPasageri(ale.filter((r) => r.directie === 'dus'))} pax</span>}
            {ale.some((r) => r.directie === 'retur') && <span class="chip sens-retur">↙ Retur · {totalPasageri(ale.filter((r) => r.directie === 'retur'))} pax</span>}
            {ale.length > 0 && <span class="chip">👥 {totalPasageri(ale)} pax</span>}
            {ale.length > 0 && <span class="chip">📋 {ale.length} rezervări</span>}
            {st !== 'terminata' && necontactati(ale).length > 0 && <span class="chip necontactat">● {necontactati(ale).length} necontactați</span>}
            {masina && <span class="chip">🚐 {masina.nume}</span>}
            {c.plecare && <span class="chip">🕒 {c.plecare}</span>}
            {c.sumaSofer !== undefined && <span class="chip">💰 {c.sumaSofer} lei</span>}
            {an.deDecontat && st !== 'viitoare' && st !== 'urmatoarea' && <span class="chip decont-da">💼 De decontat</span>}
            {an.decontata && <span class="chip decont-ok">💼 Decontată ✓</span>}
            {c.locala && <span class="chip">📍 {an.inclusaInSalariu ? 'locală, în salariu' : 'locală'}</span>}
            {an.cheltuieliToate.length > 0 && (
              <span class="chip">🧾 {textCheltuieli(an.cheltuieliToate)}</span>
            )}
            {(c.spalari ?? 0) > 0 && <span class="chip spal-da">🧽 ×{c.spalari}</span>}
          </span>
          {ale.length > 0 && (
            <span class="chips">
              {areDeIncasat(ale) ? (
                <span class="pill de-incasat">De încasat {textDeIncasat(ale)}</span>
              ) : (
                <span class="pill achitat">Achitat</span>
              )}
              {arePlataIncasata(ale) && <span class="pill incasat">Încasat {textIncasat(ale)}</span>}
            </span>
          )}
        </button>
      );
  };
  /** Cursele unei liste, pe zile. */
  const zile = (lista: typeof curse, prefix: string) =>
    grupe(lista).map((g) => (
      <section key={`${prefix}${g.data}`}>
        <h2 class="day">{fmtData(g.data)}</h2>
        {g.curse.map(card)}
      </section>
    ));
  /** O lună într-un acordeon propriu: „noiembrie 2026 (4)". */
  const luna = (m: { luna: string; curse: typeof curse }, prefix: string, deschisImplicit: boolean) => (
    <Acordeon key={`${prefix}${m.luna}`} cheie={`${prefix}${m.luna}`} nivel={2} titlu={numeLuna(m.luna)} numar={m.curse.length} deschisImplicit={deschisImplicit}>
      {zile(m.curse, `${prefix}${m.luna}`)}
    </Acordeon>
  );

  return (
    <Screen title={lat ? 'Curse' : 'Borderin'} tabs banner>
      {noi.length > 0 && (
        <div class="amintire">
          <span class="grow">
            📩 {noi.length === 1 ? 'O rezervare nouă' : `${noi.length} rezervări noi`} de la dispecer{noi.some((m) => m.editat) ? ' (unele modificate)' : ''}.
          </span>
          <button
            onClick={() => {
              seteazaTextPartajat(noi.map((m) => m.text).join('\n'));
              uita(noi.map((m) => m.id));
              go('/cursa-noua');
            }}
          >
            Adaugă
          </button>
          <button onClick={() => uita(noi.map((m) => m.id))}>Ignoră</button>
        </div>
      )}
      {deDecontat > 0 && (
        <div class="amintire">
          <span class="grow">
            💼 {deDecontat === 1 ? 'O cursă terminată așteaptă' : `${deDecontat} curse terminate așteaptă`} decontul.
          </span>
          <button onClick={() => go('/decont')}>Decontează</button>
        </div>
      )}
      {backup && (
        <div class="amintire">
          <span class="grow">
            💾 {backup.zile === null ? 'Nu ai făcut încă backup.' : `Ultimul backup: acum ${backup.zile} zile.`} Datele sunt doar în telefon.
          </span>
          <button
            onClick={async () => {
              if (await trimiteBackup()) setAscuns(true);
            }}
          >
            Backup acum
          </button>
          <button
            onClick={() => {
              amanaBackup();
              setAscuns(true);
            }}
          >
            Mai târziu
          </button>
        </div>
      )}
      {active.length === 0 && terminate.length === 0 && (
        <p class="empty">Nicio cursă încă. Apasă „Cursă nouă” și lipește mesajele de la dispecer.</p>
      )}
      {zile(active, 'a')}
      {terminate.length > 0 && (
        <Acordeon cheie="terminate" nivel={1} titlu="Terminate" numar={terminate.length} deschisImplicit={false}>
          {peLuni(nedecontate).map((m) => luna(m, 'n', true))}
          {nedecontate.length === 0 && <p class="muted">Toate cursele terminate sunt decontate.</p>}
          {decontate.length > 0 && (
            <Acordeon cheie="decontate" nivel={1} titlu="Decontate" numar={decontate.length} deschisImplicit={false}>
              {peLuni(decontate).map((m) => luna(m, 'd', false))}
            </Acordeon>
          )}
        </Acordeon>
      )}
      <button class="fab" onClick={() => go('/cursa-noua')}>
        + Cursă nouă
      </button>
    </Screen>
  );
}
