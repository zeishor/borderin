import { useEffect, useState } from 'preact/hooks';
import { go } from '../router';
import { deleteCheltuiala, deleteCursa, newId, saveBilet, saveCheltuiala, saveCursa, saveRezervare, saveSetari, useStore } from '../store';
import { datorii, textBani, fmtSuma, incasariDin, arePlataIncasata, azi, fmtMoment, fmtData, fmtSumaBilet, textCheltuieli, textDeIncasat, textIncasat, textRevolut, titluCursa, totalPasageri } from '../format';
import { Contact } from '../contactbuton';
import { ButonLipeste } from '../lipeste';
import { necontactati } from '../contact';
import { ButonCircuit, ButonCircuitRetur } from '../navcircuit';
import { orarCursa } from '../orarcursa';
import { cardurilePreluare, ordineLasare, type CardPreluare } from '../preluare';
import { planificaRetur } from '../planifica';
import { incarcaLocalitati } from '../localitati';
import { AlegePozitie } from './AlegePozitie';
import { AlegePornire } from './AlegePornire';
import { cheieAdresa, cheiePereche, oraDin, opririDinRezervari, ACASA, START } from '../ruta';
import { Incasare } from '../incasare';
import { parseMesaje } from '../parser';
import { IN_UNGARIA, oreSugerate, plecarePentruAterizare, textPlecarePentruAterizare } from '../ore';
import { stari } from '../stare';
import { aplicaPeCursa, rezervareDinExtras } from '../importa';
import { Field, Screen } from '../ui';
import { linkZbor } from '../zbor';
import { infoZborRezervare, stareChipZbor, useRezervariNoi } from '../whatsapp';
import { NavButoane } from '../navbuton';
import { traseu } from '../traseu';
import { useCerePret } from '../cerepret';
import { aplicaPret, norm, opririCursa, SURSA_MANUALA } from '../preturi';
import { pretSpalare, spalariDecontate } from '../spalatorie';
import { analizaCursa, soldCurse } from '../decontcursa';
import { impartire, textImpartire } from '../decont';
import { inRon } from '../curs';
import { extraCursa, oreCursa } from '../extra';
import { statusLocala } from '../locale';
import type { MonedaBilet, PlanRetur, Punct, Rezervare } from '../types';

const SEMN = { dus: '↗', retur: '↙' } as const;

/** Dacă secțiunea e deschisă: alegerea se ține minte pe fiecare cursă și sens; fără ea, dusul e deschis, iar returul doar dacă nu există dus. */
function deschisImplicit(cursaId: string, sens: 'dus' | 'retur', arePrimul: boolean): boolean {
  try {
    const v = localStorage.getItem(`borderin.sectiune.${cursaId}.${sens}`);
    if (v !== null) return v === '1';
  } catch {
    /* fără localStorage */
  }
  return sens === 'dus' || !arePrimul;
}

function Sectiune(props: { sens: 'dus' | 'retur'; cursaId: string; arePrimul: boolean; titlu: string; lista: Rezervare[]; doarNecontactati?: boolean; carduri?: Map<string, CardPreluare>; numere?: Map<string, number> }) {
  useRezervariNoi(); // reîmprospătează când scriptul aduce o estimare nouă de zbor
  const [deschis, setDeschis] = useState(() => deschisImplicit(props.cursaId, props.sens, props.arePrimul));
  // Cardurile la care s-a atins ora ca să se vadă ora din rezervare, nu cea estimată.
  const [oraProgramata, setOraProgramata] = useState<Set<string>>(new Set());
  const comutaOra = (id: string) => setOraProgramata((v) => { const n = new Set(v); if (!n.delete(id)) n.add(id); return n; });
  const comuta = () => {
    setDeschis(!deschis);
    try {
      localStorage.setItem(`borderin.sectiune.${props.cursaId}.${props.sens}`, deschis ? '0' : '1');
    } catch {
      /* nu se mai ține minte */
    }
  };
  // Cu plan de preluare, ordinea e cea a opririlor; ceilalți (fără oprire în plan) rămân la sfârșit, după oră.
  const nr = (r: Rezervare) => props.carduri?.get(r.id)?.nr ?? props.numere?.get(r.id) ?? Infinity;
  const sortate = [...props.lista].sort((a, b) => nr(a) - nr(b) || (a.ora ?? '').localeCompare(b.ora ?? ''));
  const afisate = props.doarNecontactati ? necontactati(sortate) : sortate;
  const fara = necontactati(sortate).length;
  return (
    <section class={`sens-${props.sens}`}>
      <button class="sectiune-cap" aria-expanded={deschis} onClick={comuta}>
        <span class="sens-semn" aria-hidden="true">{SEMN[props.sens]}</span>
        <span class="grow">{props.titlu}</span>
        <span class="muted">{totalPasageri(sortate)} pax</span>
        <span class="chevron" aria-hidden="true">▶</span>
      </button>
      {!deschis && sortate.length > 0 && (
        <p class="muted sectiune-rezumat">
          {sortate.length} rezervări{fara > 0 ? ` · ${fara} necontactați` : ''}. Atinge titlul ca să le vezi.
        </p>
      )}
      {deschis && sortate.length === 0 && <p class="muted">Nimic aici.</p>}
      {deschis && sortate.length > 0 && afisate.length === 0 && <p class="muted">Toți au fost contactați.</p>}
      {deschis && afisate.map((r) => {
        const card = props.carduri?.get(r.id);
        return (
        <div key={r.id} class={`${card ? `rez preluare ${card.stare}${card.urmator ? ' urmator' : ''}` : 'rez'} sens-${props.sens}`}>
          {(card || props.numere?.has(r.id)) && <span class="rez-nr" aria-hidden="true">{card?.nr ?? props.numere?.get(r.id)}</span>}
          <button class="rez-top" onClick={() => go(`/rezervare/${r.id}`)}>
            <span class="rez-head">
              <span class="sens-semn" role="img" aria-label={props.sens === 'dus' ? 'Dus' : 'Retur'}>{SEMN[props.sens]}</span>
              {r.ora && (() => {
                // La retur, ora de pe card e ora estimată a aterizării (verde la timp, roșie la întârziere); atinsă, arată ora din rezervare.
                const info = infoZborRezervare(r);
                const stare = stareChipZbor(info);
                const estimata = info?.estimat?.slice(11, 16);
                if (stare.clasa === 'gri' || !estimata || estimata === r.ora) {
                  return <span class={`ora${stare.clasa !== 'gri' ? ` ora-${stare.clasa}` : ''}`}>{r.ora}</span>;
                }
                const programata = oraProgramata.has(r.id);
                return (
                  <span
                    class={`ora ora-atingere${programata ? '' : ` ora-${stare.clasa}`}`}
                    role="button"
                    tabIndex={0}
                    title={programata ? `Ora din rezervare (estimare ${estimata}). Atinge ca să revii la estimare.` : `Estimare ${estimata}, în rezervare ${r.ora}. Atinge ca să vezi ora din rezervare.`}
                    onClick={(e) => { e.stopPropagation(); comutaOra(r.id); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); comutaOra(r.id); } }}
                  >
                    {programata ? r.ora : estimata}
                  </span>
                );
              })()}
              <strong class="rez-nume">{r.nume || '(fără nume)'}</strong>
              <span class="chip">👥 {r.pasageri}</span>
            </span>
            {(r.zbor || r.orasZbor || r.eticheta) && (
              <span class="chips">
                {r.zbor && (() => {
                  const { clasa, delta, titlu } = stareChipZbor(infoZborRezervare(r));
                  return (
                    <span
                      class={`chip zbor zbor-${clasa}${r.zborIncert ? ' zbor-incert' : ''}`}
                      title={r.zborIncert ? `${titlu} · cod PROBABIL, găsit automat (ora diferă de cea din rezervare): verifică-l` : r.zborDedus ? `${titlu} · cod găsit automat după oraș și oră` : titlu}
                    >
                      ✈ {r.zbor}{r.zborIncert ? ' ?' : ''}
                      {delta && <span class="zbor-delta">{delta}</span>}
                    </span>
                  );
                })()}
                {r.orasZbor && <span class="chip">{r.directie === 'dus' ? `spre ${r.orasZbor}` : r.orasZbor}</span>}
                {r.eticheta && <span class="chip">{r.eticheta}</span>}
              </span>
            )}
            {(r.preluare || r.lasare) && (
              <span class="ruta">
                <span class="ruta-linie" />
                <span class="ruta-text">{r.preluare || '?'}</span>
                <span class="ruta-text">{r.lasare || '?'}</span>
              </span>
            )}
            {r.plata.stare === 'achitat' ? (
              <span class="pill achitat">Achitat</span>
            ) : (
              <>
                {incasariDin(r.plata).length > 0 && (
                  <span class="pill achitat">
                    {[textIncasat([r]) !== '—' && `Încasat ${textIncasat([r])}`, textRevolut([r]) !== '—' && `Revolut ${textRevolut([r])}`].filter(Boolean).join(' · ')}
                  </span>
                )}
                {r.plata.anulata ? (
                  <span class="pill achitat">{r.plata.anulata.motiv === 'platit_altfel' ? 'Plătit în alt mod' : 'Nu datorează'}</span>
                ) : r.plata.datorie ? (
                  <span class="pill de-incasat">Datorie la firmă {fmtSuma(r.plata.datorie.suma, r.plata.datorie.moneda)}</span>
                ) : (
                  (incasariDin(r.plata).length === 0 || textDeIncasat([r]) !== '—') && (
                    <span class="pill de-incasat">De încasat {textDeIncasat([r])}</span>
                  )
                )}
              </>
            )}
            {r.plata.stare === 'achitat' && textDeIncasat([r]) !== '—' && (
              <span class="pill de-incasat">Restanță {textDeIncasat([r])}</span>
            )}
          </button>
          {r.zbor && linkZbor(r.zbor) && (
            <div class="actiuni">
              <a class="wa" href={linkZbor(r.zbor)} target="_blank" rel="noopener">
                ✈ Urmărește {r.zbor}
              </a>
            </div>
          )}
          {card && (
            <div class="actiuni">
              {r.preluat ? (
                <>
                  <span class="ok">✓ Preluat {new Date(r.preluat).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}</span>
                  <button onClick={() => saveRezervare({ ...r, preluat: undefined })}>Anulează</button>
                </>
              ) : (
                <>
                  <button class="incaseaza" onClick={() => saveRezervare({ ...r, preluat: Date.now() })}>✓ Preluat</button>
                  {card.ora !== undefined && <span class="muted">Planificat {oraDin(card.ora)}</span>}
                </>
              )}
            </div>
          )}
          <NavButoane preluare={r.preluare} lasare={r.lasare} />
          <Contact r={r} />
          <Incasare r={r} />
        </div>
        );
      })}
    </section>
  );
}

/** Ordinea de lăsare calculată, cu minutele dintre opriri. */
function OrdineRetur({ plan, onAlege, ocupat }: { plan: PlanRetur; onAlege: (cheie: string) => void; ocupat: boolean }) {
  const chei = [START, ...plan.opriri.map((o) => o.cheie), ACASA];
  const min = (i: number) => plan.durate[cheiePereche(chei[i], chei[i + 1])];
  const total = chei.slice(0, -1).reduce((s, _, i) => s + (min(i) ?? 0), 0);
  return (
    <div class="card">
      {plan.estimat && <p class="aviz">Durate estimate din linie dreaptă (fără cheie de rute în Setări).</p>}
      <p class="muted">De la aeroportul din Budapesta, prin toate adresele, până acasă: aproximativ {Math.floor(total / 60)} h {total % 60} min de condus.</p>
      <ol>
        {plan.opriri.map((o, i) => (
          <li key={o.cheie}>
            <strong>{o.adresa}</strong> <span class="muted">· {min(i)} min{i === 0 ? ' de la aeroport' : ' de la precedenta'}</span>
            {o.aprox && <span class="chip aprox"> ⚠ poziție aproximativă</span>}{' '}
            <button disabled={ocupat} onClick={() => onAlege(o.cheie)}>
              📍 {o.aprox ? 'Alege poziția' : 'Schimbă poziția'}
            </button>
          </li>
        ))}
        <li class="muted">Acasă · {min(plan.opriri.length)} min de la ultima</li>
      </ol>
    </div>
  );
}

export function CursaScreen({ id }: { id: string }) {
  const { curse, rezervari, masini, bilete, setari, deconturi, cheltuieli } = useStore();
  const [adauga, setAdauga] = useState('');
  const [descriere, setDescriere] = useState('');
  const [sumaNoua, setSumaNoua] = useState('');
  const [monedaNoua, setMonedaNoua] = useState<MonedaBilet>('RON');
  const [fotoNoua, setFotoNoua] = useState<File>();
  const [doarNecontactati, setDoarNecontactati] = useState(false);
  const [alegeRetur, setAlegeRetur] = useState<string | undefined>();
  const { element, calculeaza } = useCerePret();
  const cursa = curse.find((c) => c.id === id);
  if (!cursa) return <Screen title="Cursă" backTo="/"><p class="empty">Cursa nu există.</p></Screen>;

  const ale = rezervari.filter((r) => r.cursaId === id);
  const aleBilete = bilete.filter((b) => b.cursaId === id);
  const dus = ale.filter((r) => r.directie === 'dus');
  const retur = ale.filter((r) => r.directie === 'retur');
  const sugerat = oreSugerate(ale, setari, cursa.destinatie);
  const dinAterizare = plecarePentruAterizare(ale, setari, cursa.destinatie);
  // Culorile cardurilor depind de ora curentă: se reîmprospătează din jumătate în jumătate de minut.
  const [, tic] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tic((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const [lucreazaRetur, setLucreazaRetur] = useState(false);
  const [eroareRetur, setEroareRetur] = useState('');
  const acum = new Date();
  const carduri = cardurilePreluare(cursa.plan, orarCursa(cursa, ale, setari).orar, dus, acum.getHours() * 60 + acum.getMinutes(), cursa.data === azi());
  const set = (patch: Partial<typeof cursa>) => saveCursa({ ...cursa, ...patch });

  const masina = masini.find((m) => m.id === cursa.masinaId);
  const spalari = cursa.spalari ?? 0;
  const pret = pretSpalare(masina, setari);
  const decontate = spalariDecontate(id, deconturi);
  const analiza = analizaCursa(cursa, { rezervari, bilete, deconturi, masini, setari, curse, cheltuieli });
  const locala = statusLocala(curse, cursa, setari.curseLocaleInclusePeLuna);
  const rezultat = soldCurse([analiza], setari.cursuri);
  const fmtLei = (x: number) => `${Math.round(x * 100) / 100} lei`;

  async function adaugaCheltuiala() {
    const suma = Number(sumaNoua.replace(',', '.'));
    if (!(suma > 0)) return;
    const acum = Date.now();
    await saveCheltuiala({
      id: newId(),
      cursaId: id,
      creat: acum,
      modificat: acum,
      descriere: descriere.trim(),
      suma,
      moneda: monedaNoua,
      foto: fotoNoua,
    });
    setDescriere('');
    setSumaNoua('');
    setFotoNoua(undefined);
  }

  const planRetur = cursa.planRetur;
  const opririRetur = opririDinRezervari(retur, 'retur');
  const schimbatRetur = !!planRetur && opririRetur.map((o) => o.cheie).sort().join('|') !== planRetur.opriri.map((o) => o.cheie).sort().join('|');
  const numereRetur = new Map(retur.flatMap((r) => { const n = planRetur && !schimbatRetur ? ordineLasare(planRetur, r) : undefined; return n ? [[r.id, n] as [string, number]] : []; }));

  /** Poziția aleasă de șofer pentru o adresă de retur: se ține minte pentru adresa ei și ordinea se recalculează. */
  async function alegePozitiaRetur(cheie: string, punct: Punct, eticheta?: string) {
    const oprire = planRetur?.opriri.find((o) => o.cheie === cheie);
    setAlegeRetur(undefined);
    if (!oprire) return;
    const noi = { ...setari, pozitiiAdrese: { ...setari.pozitiiAdrese, [cheieAdresa(oprire.adresa)]: { ...punct, eticheta } } };
    await saveSetari(noi);
    await calculeazaRetur(noi);
  }

  async function calculeazaRetur(setariFolosite = setari) {
    setLucreazaRetur(true);
    setEroareRetur('');
    try {
      await saveCursa({ ...cursa!, planRetur: await planificaRetur(retur, setariFolosite, await incarcaLocalitati(), cursa!.planRetur) });
    } catch (e) {
      setEroareRetur(e instanceof Error ? e.message : 'Calculul a eșuat.');
    } finally {
      setLucreazaRetur(false);
    }
  }

  async function recalculeaza() {
    await saveCursa(aplicaPret(cursa!, await calculeaza(opririCursa(cursa!, ale))));
  }

  async function adaugaMesaje() {
    const rezultat = parseMesaje(adauga);
    const noi = rezultat.rezervari.map((e) => rezervareDinExtras(id, e));
    for (const r of noi) await saveRezervare(r);
    let actualizata = aplicaPeCursa(cursa!, rezultat, [...ale, ...noi], setari);
    // Opriri noi pot schimba suma, dar o sumă scrisă manual nu se atinge.
    if (actualizata.sumaSursa !== SURSA_MANUALA) {
      actualizata = aplicaPret(actualizata, await calculeaza(opririCursa(actualizata, [...ale, ...noi])));
    }
    await saveCursa(actualizata);
    setAdauga('');
  }

  async function scaneaza(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const foto = input.files?.[0];
    input.value = '';
    if (!foto) return;
    const acum = Date.now();
    const bid = newId();
    await saveBilet({ id: bid, cursaId: id, creat: acum, modificat: acum, moneda: 'HUF', foto });
    go(`/bilet/${bid}`);
  }

  async function sterge() {
    if (confirm('Ștergi cursa și toate rezervările ei?')) {
      await deleteCursa(id);
      go('/');
    }
  }

  return (
    <Screen title={titluCursa(cursa)} backTo="/">
      <p class="muted">{fmtData(cursa.data)}</p>
      <p class="muted">{traseu(cursa, ale).join(' → ')}</p>

      {cursa.inchisa ? (
        <div class="row">
          <span class="grow muted">✓ Cursă închisă manual.</span>
          <button onClick={() => set({ inchisa: undefined })}>Redeschide</button>
        </div>
      ) : (
        // O cursă deja trecută de ora estimată nu mai are ce închide.
        stari([cursa], setari, Date.now()).get(id) !== 'terminata' && (
          <button class="primary" onClick={() => confirm('Închid cursa? Trece la „Terminate”.') && set({ inchisa: Date.now() })}>
            ✓ Închide cursa
          </button>
        )
      )}

      <div class="grid">
        <Field label="Suma pentru șofer (lei)">
          <input
            type="number"
            min={0}
            value={cursa.sumaSofer ?? ''}
            onInput={(e) => {
              const v = Number(e.currentTarget.value);
              set(v > 0 ? { sumaSofer: v, sumaSursa: SURSA_MANUALA } : { sumaSofer: undefined, sumaSursa: SURSA_MANUALA });
            }}
          />
        </Field>
        <button onClick={recalculeaza}>Recalculează din prețuri</button>
      </div>
      <p class="muted">
        {cursa.sumaSursa === SURSA_MANUALA ? 'Introdusă manual.' : (cursa.sumaSursa ?? 'Nicio sumă încă.')}
      </p>
      {element}

      <div class="grid">
        <Field label="Destinația">
          <input value={cursa.destinatie} onInput={(e) => set({ destinatie: e.currentTarget.value })} />
        </Field>
        <Field label="Mașina">
          <select value={cursa.masinaId ?? ''} onChange={(e) => set({ masinaId: e.currentTarget.value || undefined })}>
            <option value="">—</option>
            {masini.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nume} ({m.locuri} locuri)
              </option>
            ))}
          </select>
        </Field>
        <Field label="Plecare din Timișoara">
          <input type="time" value={cursa.plecare ?? ''} onInput={(e) => set({ plecare: e.currentTarget.value || undefined })} />
          {!cursa.plecare && sugerat.plecare && (
            <button class="link" onClick={() => set({ plecare: sugerat.plecare })}>
              Propus din zbor: {sugerat.plecare} · aplică
            </button>
          )}
          {!cursa.plecare && dinAterizare && (
            <button class="link" onClick={() => set({ plecare: dinAterizare.ora })}>
              {textPlecarePentruAterizare(dinAterizare)} · aplică
            </button>
          )}
        </Field>
        <Field label="Retur de la">
          <input type="time" value={cursa.retur ?? ''} onInput={(e) => set({ retur: e.currentTarget.value || undefined })} />
          {!cursa.retur && sugerat.retur && (
            <button class="link" onClick={() => set({ retur: sugerat.retur })}>
              Propus din preluare: {sugerat.retur} · aplică
            </button>
          )}
        </Field>
      </div>

      <div class="total">
        <span>De încasat</span>
        <strong>{textDeIncasat(ale)}</strong>
      </div>
      {arePlataIncasata(ale) && (
        <div class="total">
          <span>Total încasat</span>
          <strong>{textIncasat(ale)}</strong>
        </div>
      )}
      {textRevolut(ale) !== '—' && (
        <div class="total">
          <span>Pe Revolut (nu sunt la tine)</span>
          <strong>{textRevolut(ale)}</strong>
        </div>
      )}
      {textBani(datorii(ale)) !== '—' && (
        <div class="total">
          <span>Datorii la firmă (nu le încasezi tu)</span>
          <strong>{textBani(datorii(ale))}</strong>
        </div>
      )}

      {ale.length > 0 && (
        <>
          <div class="total">
            <span>Contactați</span>
            <strong>
              {ale.length - necontactati(ale).length} din {ale.length}
            </strong>
          </div>
          {necontactati(ale).length > 0 && (
            <button onClick={() => setDoarNecontactati(!doarNecontactati)}>
              {doarNecontactati ? 'Arată toți pasagerii' : `Arată doar necontactații (${necontactati(ale).length})`}
            </button>
          )}
        </>
      )}

      {dus.some((r) => r.preluare) && IN_UNGARIA.test(norm(cursa.destinatie)) && (
        <button class="primary" onClick={() => go(`/plan/${id}`)}>
          🗺 Plan de preluare
        </button>
      )}
      {cursa.plan && dus.some((r) => r.preluare) && <ButonCircuit plan={cursa.plan} rezervari={dus} />}

      <Sectiune sens="dus" cursaId={cursa.id} arePrimul={false} titlu={`Dus: Timișoara → ${cursa.destinatie || '?'}`} lista={dus} doarNecontactati={doarNecontactati} carduri={carduri} />
      <Sectiune sens="retur" cursaId={cursa.id} arePrimul={dus.length > 0} titlu={`Retur: ${cursa.destinatie || '?'} → Timișoara`} lista={retur} doarNecontactati={doarNecontactati} numere={numereRetur} />
      {opririRetur.length > 0 && (
        <>
          <AlegePornire tip="retur" />
          <button class="primary" disabled={lucreazaRetur} onClick={() => void calculeazaRetur()}>
            {lucreazaRetur ? 'Calculez…' : planRetur ? 'Recalculează ordinea de retur' : '🗺 Calculează cea mai rapidă ordine de retur'}
          </button>
          {eroareRetur && <p class="aviz">{eroareRetur}</p>}
          {schimbatRetur && <p class="aviz">Rezervările de retur s-au schimbat. Recalculează ordinea.</p>}
          {planRetur && !schimbatRetur && <OrdineRetur plan={planRetur} ocupat={lucreazaRetur} onAlege={setAlegeRetur} />}
        </>
      )}
      {alegeRetur && planRetur?.opriri.some((o) => o.cheie === alegeRetur) && (
        <AlegePozitie
          adresa={planRetur.opriri.find((o) => o.cheie === alegeRetur)!.adresa}
          onAlege={(p, e) => void alegePozitiaRetur(alegeRetur, p, e)}
          onClose={() => setAlegeRetur(undefined)}
        />
      )}
      <ButonCircuitRetur rezervari={retur} plan={planRetur && !schimbatRetur ? planRetur : undefined} />

      <h2 class="day">Spălătorie</h2>
      <div class="row">
        <button class="primary grow" disabled={!masina} onClick={() => set({ spalari: spalari + 1 })}>
          🧽 Spălătorie{spalari > 0 ? ` ×${spalari}` : ''}
        </button>
        {spalari > decontate && (
          <button aria-label="Scade o spălare" onClick={() => set({ spalari: spalari - 1 || undefined })}>
            −1
          </button>
        )}
      </div>
      <p class="muted">
        {!masina
          ? 'Alege mașina cursei ca să se știe ce sumă se decontează.'
          : pret > 0
            ? `${pret} lei la fiecare spălare${spalari > 0 ? ` · în total ${pret * spalari} lei` : ''}${decontate > 0 ? ` · ${decontate} deja decontate` : ''}`
            : 'Suma pentru spălătorie nu e setată (Setări).'}
      </p>

      <h2 class="day">Decont</h2>
      <div class="decont-cursa">
        <span class="linie">
          💼 Cursă:{' '}
          {analiza.inclusaInSalariu
            ? `${fmtLei(cursa.sumaSofer ?? 0)} · inclusă în salariu`
            : analiza.sumaCursa > 0
              ? `${fmtLei(analiza.sumaCursa)}${extraCursa(cursa, setari) > 0 ? ` (din care ${fmtLei(extraCursa(cursa, setari))} extra: ${(oreCursa(cursa, setari) ?? 0).toFixed(1)} h, peste ${setari.extraDupaOre} ore)` : ''}`
              : (cursa.sumaSofer ?? 0) > 0
                ? `${fmtLei(cursa.sumaSofer ?? 0)} (decontată)`
                : 'fără sumă încă'}
        </span>
        <span class="linie">
          🅿️ Bilet parcare:{' '}
          {aleBilete.length > 0
            ? aleBilete
                .map((b) => {
                  const ron = b.suma && b.moneda !== 'RON' ? inRon(b.suma, b.moneda, setari.cursuri) : undefined;
                  return `${b.suma ? fmtSumaBilet(b.suma, b.moneda) : 'sumă necitită'}${ron !== undefined ? ` (≈ ${fmtLei(ron)})` : ''}`;
                })
                .join(' + ')
            : cursa.faraBilet
              ? 'fără bilet'
              : 'încă nu e adăugat'}
        </span>
        {analiza.cheltuieliToate.length > 0 && (
          <span class="linie">
            🧾 Cheltuieli extra: {textCheltuieli(analiza.cheltuieliToate)}
          </span>
        )}
        <span class="linie">
          🧽 Spălătorie: {spalari > 0 ? `×${spalari} · ${fmtLei(pret * spalari)}` : 'nu'}
        </span>
        {analiza.deDecontat && (
          <span class="linie rezumat">
            Partea ta {fmtLei(rezultat.deLuat)}
            {analiza.incasat.EUR + analiza.incasat.RON + analiza.incasat.GBP + analiza.incasat.CHF > 0 && rezultat.lipsa.length === 0
              ? ` · ${textImpartire(impartire(analiza.incasat, rezultat.deLuat, setari.cursuri))}`
              : ''}
          </span>
        )}
        {analiza.decontata && <span class="linie ok">✓ Decontată</span>}
      </div>
      <label class="row">
        <input
          type="checkbox"
          style="width:auto;min-height:0"
          checked={!!cursa.locala}
          onChange={(e) => set({ locala: e.currentTarget.checked || undefined })}
        />
        <span>Cursă locală (poate fi inclusă în salariu)</span>
      </label>
      {locala && (
        <p class="muted">
          {locala.inclusa
            ? `📍 A ${locala.rang}-a cursă locală din lună, din ${setari.curseLocaleInclusePeLuna} incluse în salariu: nu se decontează (banii încasați se predau ca de obicei).`
            : setari.curseLocaleInclusePeLuna > 0
              ? `📍 A ${locala.rang}-a cursă locală din lună; doar primele ${setari.curseLocaleInclusePeLuna} sunt incluse în salariu, deci aceasta se decontează.`
              : '📍 Nicio cursă locală inclusă în salariu: setează numărul în Setări → Prețuri și salariu.'}
        </p>
      )}
      {aleBilete.length === 0 && (
        <label class="row">
          <input
            type="checkbox"
            style="width:auto;min-height:0"
            checked={!!cursa.faraBilet}
            onChange={(e) => set({ faraBilet: e.currentTarget.checked || undefined })}
          />
          <span>Fără bilet de parcare la această cursă</span>
        </label>
      )}
      <button class="primary" disabled={!analiza.deDecontat} onClick={() => go(`/decont/${id}`)}>
        Decontează această cursă
      </button>
      <p class="muted">Decontul nu se blochează dacă lipsește ceva: poți adăuga biletul sau spălarea și după.</p>

      <h2 class="day">Cheltuieli extra</h2>
      {analiza.cheltuieliToate.length === 0 && <p class="muted">Nicio cheltuială extra la această cursă.</p>}
      {analiza.cheltuieliToate.map((x) => (
        <div class="row" key={x.id}>
          <span class="grow">
            🧾 {x.descriere || 'Cheltuială'} · <strong>{fmtSumaBilet(x.suma, x.moneda)}</strong>
            {x.foto && (
              <>
                {' '}
                <button class="chip adauga" onClick={() => window.open(URL.createObjectURL(x.foto!), '_blank')}>
                  📷 bon
                </button>
              </>
            )}
            {!analiza.cheltuieli.some((c) => c.id === x.id) && <span class="muted"> · decontată</span>}
          </span>
          <button
            class="icon"
            aria-label="Șterge cheltuiala"
            onClick={() => confirm(`Ștergi cheltuiala „${x.descriere || 'fără descriere'}"?`) && deleteCheltuiala(x.id)}
          >
            ✕
          </button>
        </div>
      ))}
      <div class="row">
        <input class="grow" placeholder="Descriere (ex. taxă de drum)" value={descriere} onInput={(e) => setDescriere(e.currentTarget.value)} />
      </div>
      <div class="row">
        <input
          class="grow"
          inputMode="decimal"
          placeholder="Suma"
          value={sumaNoua}
          onInput={(e) => setSumaNoua(e.currentTarget.value)}
        />
        <select class="narrow-select" value={monedaNoua} onChange={(e) => setMonedaNoua(e.currentTarget.value as MonedaBilet)}>
          <option value="RON">lei</option>
          <option value="EUR">€</option>
          <option value="HUF">Ft</option>
        </select>
        <label class="btn doar-telefon">
          {fotoNoua ? '📷 ✓' : '📷'}
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => setFotoNoua(e.currentTarget.files?.[0] ?? undefined)} />
        </label>
        <button onClick={adaugaCheltuiala} disabled={!(Number(sumaNoua.replace(',', '.')) > 0)}>
          Adaugă
        </button>
      </div>
      <p class="muted">Se decontează odată cu cursa. Poza bonului e opțională.</p>

      <h2 class="day">Bilete aeroport</h2>
      {aleBilete.map((b) => (
        <button key={b.id} class="card" onClick={() => go(`/bilet/${b.id}`)}>
          <strong>{b.suma ? fmtSumaBilet(b.suma, b.moneda) : 'Bilet (sumă necitită)'}</strong>
          <span class="muted">
            {b.intrare ? fmtMoment(b.intrare) : '?'} → {b.iesire ? fmtMoment(b.iesire) : '?'}
          </span>
        </button>
      ))}
      <button class="primary doar-telefon" onClick={() => go(`/scaneaza/${id}`)}>
        Scanează bilet (automat)
      </button>
      <div class="row">
        <label class="btn grow doar-telefon">
          Fă poză biletului
          <input type="file" accept="image/*" capture="environment" hidden onChange={scaneaza} />
        </label>
        <label class="btn">
          Din galerie
          <input type="file" accept="image/*" hidden onChange={scaneaza} />
        </label>
      </div>
      {aleBilete.length > 0 && (
        <div class="total">
          <span>Cheltuieli de decontat</span>
          <strong>{textCheltuieli(aleBilete)}</strong>
        </div>
      )}

      <ButonLipeste onText={setAdauga} />
      <Field label="Adaugă mesaje în cursă">
        <textarea
          rows={5}
          value={adauga}
          placeholder="Lipește mesajele de la dispecer…"
          onInput={(e) => setAdauga(e.currentTarget.value)}
        />
      </Field>
      <button class="primary" disabled={!adauga.trim()} onClick={adaugaMesaje}>
        Adaugă mesajele
      </button>

      <Field label="Note">
        <textarea rows={3} value={cursa.note ?? ''} onInput={(e) => set({ note: e.currentTarget.value || undefined })} />
      </Field>

      <button class="danger" onClick={sterge}>
        Șterge cursa
      </button>
    </Screen>
  );
}
