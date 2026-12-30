import { useState } from 'preact/hooks';
import { saveCursa, saveRezervare, saveSetari, useStore } from '../store';
import { AlegePozitie } from './AlegePozitie';
import { Field, Screen } from '../ui';
import { fmtData } from '../format';
import { incarcaLocalitati } from '../localitati';
import { linkNavigatie } from '../nav';
import { waDigits, waLink } from '../phone';
import { ButonCircuit } from '../navcircuit';
import { orarCursa } from '../orarcursa';
import { planifica, reaplica } from '../planifica';
import { AlegePornire } from './AlegePornire';
import {
  AEROPORT, GRANITA, START, cheieAdresa, cheiePereche, destinatiiDinRezervari, durata, lantDupaGranita, opririDinRezervari, oraDin, ordiniAlternative, sosireAdresa,
} from '../ruta';
import type { PlanPreluare, Punct } from '../types';

export function PlanScreen({ id }: { id: string }) {
  const { curse, rezervari, setari } = useStore();
  const [lucreaza, setLucreaza] = useState(false);
  const [eroare, setEroare] = useState('');
  const [alegePentru, setAlegePentru] = useState<string | undefined>();
  const cursa = curse.find((c) => c.id === id);
  if (!cursa) return <Screen title="Plan de preluare" backTo="/"><p class="empty">Cursa nu există.</p></Screen>;

  const ale = rezervari.filter((r) => r.cursaId === id);
  const plan = cursa.plan;
  const actuale = opririDinRezervari(ale);
  const schimbat =
    !!plan &&
    (actuale.map((o) => o.cheie).sort().join('|') !== plan.opriri.map((o) => o.cheie).sort().join('|') ||
      destinatiiDinRezervari(ale).map((o) => o.cheie).sort().join('|') !== (plan.destinatii ?? []).map((o) => o.cheie).sort().join('|'));
  const setPlan = (p: PlanPreluare) => saveCursa({ ...cursa, plan: p });

  async function calculeaza() {
    setLucreaza(true);
    setEroare('');
    try {
      await setPlan(await planifica(ale, setari, await incarcaLocalitati(), cursa!.plan, cursa));
    } catch (e) {
      setEroare(e instanceof Error ? e.message : 'Calculul a eșuat.');
    } finally {
      setLucreaza(false);
    }
  }

  const { zbor, zborScris, fus, tinta, orar, plecareCalculata, plecareAleasa, destinatii } = orarCursa(cursa, ale, setari);
  const oraInput = (min: number) => (min >= 0 && min < 1440 ? oraDin(min) : '');
  /** Ora de plecare aleasă de șofer; recalculează duratele pentru noile ore. */
  async function seteazaPlecare(hhmm: string) {
    if (!/^\d{1,2}:\d{2}$/.test(hhmm)) return;
    const nou = { ...plan!, plecare: hhmm };
    await setPlan(nou);
    setLucreaza(true);
    try {
      await setPlan(await reaplica(nou, ale, setari, await incarcaLocalitati(), cursa!));
    } catch {
      /* rămân duratele de până acum */
    } finally {
      setLucreaza(false);
    }
  }
  const alegePlecare = (v: string) => void seteazaPlecare(v);
  /** Ora la care vrei să ajungi la primul pasager: plecarea se deduce din durata drumului până la el. */
  const alegePrimul = (v: string) => {
    const prima = plan!.opriri[0];
    if (!prima || !/^\d{1,2}:\d{2}$/.test(v)) return;
    const [h, m] = v.split(':').map(Number);
    const plecare = h * 60 + m - durata(plan!, START, prima.cheie);
    if (plecare >= 0) void seteazaPlecare(oraDin(plecare));
  };
  /** Ora la care vrei să ajungi la o adresă de destinație: orele de după graniță și preluările se recalculează de la ea. */
  async function seteazaSosire(cheie: string, hhmm: string) {
    if (!/^\d{1,2}:\d{2}$/.test(hhmm)) return;
    await seteazaPlanSiRecalculeaza({ ...plan!, sosiri: { ...plan!.sosiri, [cheie]: hhmm } });
  }
  const seteazaOrdineDupaGranita = (dupaAeroport: boolean) => seteazaPlanSiRecalculeaza({ ...plan!, adreseDupaAeroport: dupaAeroport || undefined });
  async function seteazaPlanSiRecalculeaza(nou: PlanPreluare) {
    await setPlan(nou);
    setLucreaza(true);
    setEroare('');
    try {
      await setPlan(await reaplica(nou, ale, setari, await incarcaLocalitati(), cursa!));
    } catch (e) {
      setEroare(`Am păstrat alegerea, dar nu am putut recalcula duratele: ${e instanceof Error ? e.message : 'eroare necunoscută'}`);
    } finally {
      setLucreaza(false);
    }
  }
  const alternative = plan ? ordiniAlternative(plan) : [];

  /** Mută o oprire și recalculează duratele (trafic prezis, meteo) pentru noua ordine, fără s-o schimbe. */
  async function muta(i: number, pas: number) {
    const opriri = [...plan!.opriri];
    [opriri[i], opriri[i + pas]] = [opriri[i + pas], opriri[i]];
    await seteazaOrdine(opriri);
  }

  async function seteazaOrdine(opriri: PlanPreluare['opriri']) {
    const nou = { ...plan!, opriri };
    await setPlan(nou);
    setLucreaza(true);
    setEroare('');
    try {
      await setPlan(await reaplica(nou, ale, setari, await incarcaLocalitati(), cursa!));
    } catch (e) {
      setEroare(`Ordinea e păstrată, dar nu am putut recalcula duratele: ${e instanceof Error ? e.message : 'eroare necunoscută'}`);
    } finally {
      setLucreaza(false);
    }
  }

  /** Poziția aleasă de șofer pentru o oprire: se ține minte pentru adresa ei și se recalculează duratele. */
  async function alegePozitia(cheie: string, punct: Punct, eticheta?: string) {
    const oprire = plan!.opriri.find((o) => o.cheie === cheie);
    if (!oprire) return;
    setAlegePentru(undefined);
    await saveSetari({ ...setari, pozitiiAdrese: { ...setari.pozitiiAdrese, [cheieAdresa(oprire.adresa)]: { ...punct, eticheta } } });
    await seteazaOrdine(plan!.opriri.map((o) => (o.cheie === cheie ? { ...o, punct, aprox: false, gasit: eticheta, ales: true } : o)));
  }

  /** Durata unui drum, cu posibilitatea de a o corecta. Funcție, nu componentă: câmpul nu se recreează. */
  function drum(a: string, b: string) {
    const k = cheiePereche(a, b);
    const corectata = plan!.corectii[k] !== undefined;
    const meteo = plan!.meteo?.[k];
    return (
      <>
      <div class="drum">
        ↓ drum
        <input
          type="number"
          inputMode="numeric"
          min={0}
          aria-label="Minute de drum"
          value={durata(plan!, a, b)}
          onChange={(e) => {
            const corectii = { ...plan!.corectii };
            const v = e.currentTarget.value;
            if (v === '') delete corectii[k];
            else corectii[k] = Math.max(0, Number(v) || 0);
            setPlan({ ...plan!, corectii });
          }}
        />
        min{corectata ? ' (corectat)' : ''}
      </div>
      {meteo && !corectata && (
        <p class="meteo">
          🌧 +{Math.round(meteo.factor * 100)}% din cauza vremii ({meteo.motiv}) · fără meteo: {meteo.normal} min
        </p>
      )}
      </>
    );
  }

  /** Pasagerii anunțați de pe această oprire se marchează ca „contactați". */
  const marcheazaContactat = (telefon: string) => {
    for (const r of ale) {
      if (r.telefoane.some((t) => waDigits(t.numar) === waDigits(telefon))) {
        saveRezervare({ ...r, contactat: { la: Date.now(), canal: 'whatsapp' } });
      }
    }
  };
  const mesaj = (ora: number, adresa: string) =>
    `Bună ziua! Sunt șoferul dumneavoastră. Data cursei: ${fmtData(cursa.data)}. Vă preiau la ora ${oraDin(ora)} de la ${adresa}. Mulțumesc!`;
  const start = plan?.startGasit === 'locația curentă' ? 'Locația curentă' : setari.adresaPornire || 'Timisoara';

  return (
    <Screen title="Plan de preluare" backTo={`/cursa/${id}`}>
      {!setari.adresaPornire && setari.pornireDinLocatie === false && <p class="muted">Completează în Setări punctul de plecare; acum ruta pornește din centrul Timișoarei.</p>}
      {setari.pornireDinLocatie !== false && plan && plan.startGasit !== 'locația curentă' && <p class="muted">Locația curentă nu a fost disponibilă (permisiune sau GPS), așa că ruta pornește din {setari.adresaPornire || 'centrul Timișoarei'}.</p>}
      <AlegePornire tip="tur" />
      <button class="primary" disabled={lucreaza} onClick={calculeaza}>
        {lucreaza ? 'Calculez…' : plan ? 'Recalculează ruta' : 'Calculează ruta'}
      </button>
      {eroare && <p class="aviz">{eroare}</p>}
      {!setari.orsCheie && !setari.tomtomCheie && !setari.mapboxCheie && <p class="muted">Fără cheie TomTom, Mapbox sau openrouteservice (Setări), duratele sunt doar estimate din distanțe.</p>}
      {schimbat && <p class="aviz">Rezervările s-au schimbat. Recalculează ruta.</p>}

      {plan && (
        <>
          {plan.avertizari?.map((a) => (
            <p class="muted" key={a}>
              ⚠ {a}
            </p>
          ))}
          {plan.estimat && <p class="aviz">Durate estimate din linie dreaptă. Verifică-le înainte să le anunți.</p>}
          {plan.traficPrezis && <p class="muted">Duratele țin cont de traficul prezis pentru ora fiecărei porțiuni.</p>}
          {setari.meteoActiv && !plan.estimat && (
            <p class="muted">
              {Object.keys(plan.meteo ?? {}).length
                ? `Meteo adaugă ${Object.values(plan.meteo!).reduce((s, m) => s + Math.round(m.normal * m.factor), 0)} min în total (prognoză Open-Meteo, estimare prudentă).`
                : 'Prognoza nu arată condiții care să încetinească drumul (sau nu e disponibilă pentru această zi).'}
            </p>
          )}
          {zbor !== undefined && !zborScris && <p class="muted">Primul zbor: {oraDin(zbor - fus)}. Orele de mai jos se calculează înapoi de la el.</p>}
          {(zbor === undefined || zborScris) && (
            <Field label="Ora primului zbor">
              <input type="time" value={plan.zbor ?? ''} onInput={(e) => setPlan({ ...plan, zbor: e.currentTarget.value || undefined })} />
            </Field>
          )}
          {zbor === undefined && <p class="muted">Nicio oră de zbor în rezervări. Scrie ora primului zbor ca să calculez orele de preluare.</p>}

          {orar && (
            <>
              <Field label="Plec de acasă la">
                <input type="time" value={oraInput(orar.plecare)} onChange={(e) => alegePlecare(e.currentTarget.value)} />
              </Field>
              {orar.opriri[0] && (
                <Field label="Ajung la primul pasager la">
                  <input type="time" value={oraInput(orar.opriri[0].ora)} onChange={(e) => alegePrimul(e.currentTarget.value)} />
                </Field>
              )}
              {plecareAleasa ? (
                <p class="muted">
                  Ora aleasă de tine; orele de preluare se calculează de la ea.
                  {plecareCalculata !== undefined && <> Calculată din zbor: {oraDin(plecareCalculata)}.</>}{' '}
                  <button class="link" onClick={() => setPlan({ ...plan, plecare: undefined })}>
                    Revino la ora calculată
                  </button>
                </p>
              ) : (
                <p class="muted">Calculată din zbor, ca să ajungi la timp. Schimb-o ca să ajungi mai devreme la pasageri.</p>
              )}
            </>
          )}
          {orar && orar.plecare >= 0 && cursa.plecare !== oraDin(orar.plecare) && (
            <button class="link" onClick={() => saveCursa({ ...cursa, plecare: oraDin(orar.plecare) })}>
              Pune {oraDin(orar.plecare)} ca oră de plecare a cursei
            </button>
          )}
          <p class="muted">
            {start}
            {plan.startAprox ? ' (poziție aproximativă)' : ''}
            {plan.startGasit ? ` · găsit: ${plan.startGasit}` : ''}
          </p>

          {plan.opriri.map((salvata, i) => {
            // Numele, telefonul și numărul de pasageri vin din rezervările de acum.
            const o = { ...salvata, ...actuale.find((x) => x.cheie === salvata.cheie) };
            const ora = orar?.opriri[i].ora;
            return (
              <div key={o.cheie}>
                {drum(i ? plan.opriri[i - 1].cheie : START, o.cheie)}
                <div class="card oprire">
                  <div class="row">
                    <strong class="ora-oprire">{ora === undefined ? '—' : oraDin(ora)}</strong>
                    <span class="grow">
                      {o.nume.join(', ') || 'Fără nume'} · {o.pasageri} pax
                    </span>
                    <button aria-label="Mută mai devreme" disabled={lucreaza || i === 0} onClick={() => muta(i, -1)}>
                      ↑
                    </button>
                    <button aria-label="Mută mai târziu" disabled={lucreaza || i === plan.opriri.length - 1} onClick={() => muta(i, 1)}>
                      ↓
                    </button>
                  </div>
                  <span class="muted">{o.adresa}</span>
                  {o.aprox && <span class="chip aprox">⚠ poziție aproximativă</span>}
                  {o.ales && <span class="chip">📍 poziție aleasă de tine</span>}
                  {!plan.estimat && (
                    <span class="muted gasit">{o.gasit ? `Găsit pe hartă: ${o.gasit}` : 'Negăsit pe hartă: folosesc centrul localității.'}</span>
                  )}
                  <div class="actiuni">
                    {o.telefon && ora !== undefined && (
                      <a class="wa" href={`${waLink(o.telefon)}?text=${encodeURIComponent(mesaj(ora, o.adresa))}`} target="_blank" rel="noopener" onClick={() => marcheazaContactat(o.telefon!)}>
                        💬 Anunță ora
                      </a>
                    )}
                    <a class="wa" href={linkNavigatie(o.punct && !o.aprox ? `${o.punct.lat}, ${o.punct.lon}` : o.adresa)} target="_blank" rel="noopener">
                      🧭 Navighează
                    </a>
                    {!plan.estimat && (
                      <button disabled={lucreaza} onClick={() => setAlegePentru(o.cheie)}>
                        📍 {o.aprox ? 'Alege poziția' : 'Schimbă poziția'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {drum(plan.opriri[plan.opriri.length - 1].cheie, GRANITA)}
          {orar && (
            <>
              <div class="total">
                <span>La graniță ({setari.punctGranita || 'Nadlac'})</span>
                <strong>{oraDin(orar.granita)}</strong>
              </div>
              <div class="total">
                <span>Ieși din țară (+{setari.minuteGranita} min)</span>
                <strong>{oraDin(orar.iesire)}</strong>
              </div>
            </>
          )}
          {destinatii.length > 0 && (
            <div class="card">
              <p>Adrese de destinație (hotel, nu aeroport). După graniță mergi:</p>
              <div class="actiuni">
                <button class={plan.adreseDupaAeroport ? '' : 'primary'} disabled={lucreaza} onClick={() => seteazaOrdineDupaGranita(false)}>
                  Adresa → aeroport
                </button>
                <button class={plan.adreseDupaAeroport ? 'primary' : ''} disabled={lucreaza} onClick={() => seteazaOrdineDupaGranita(true)}>
                  Aeroport → adresa
                </button>
              </div>
            </div>
          )}
          {lantDupaGranita({ destinatii, adreseDupaAeroport: plan.adreseDupaAeroport }).map((k, i, lant) => {
            const precedent = i ? lant[i - 1] : GRANITA;
            const ora = orar?.dupa.find((x) => x.cheie === k)?.ora;
            if (k === AEROPORT) {
              return (
                <div key={k}>
                  {drum(precedent, AEROPORT)}
                  {orar && (
                    <div class={tinta !== undefined && orar.aeroport > tinta + 5 ? 'total sold-predat' : 'total'}>
                      <span>Aeroport Budapesta (ora Ungariei)</span>
                      <strong>{oraDin(orar.aeroport - fus)}</strong>
                    </div>
                  )}
                  {orar && zbor !== undefined && (
                    <p class="muted">
                      Primul zbor: {oraDin(zbor - fus)}. {zbor >= orar.aeroport ? 'Ajungi' : 'Întârzii: ajungi'} cu{' '}
                      {Math.round((Math.abs(zbor - orar.aeroport) / 60) * 10) / 10} h {zbor >= orar.aeroport ? 'înainte' : 'după decolare'}.
                    </p>
                  )}
                </div>
              );
            }
            const d = destinatii.find((x) => x.cheie === k)!;
            const dorita = sosireAdresa(plan, d);
            const tarziu = ora !== undefined && dorita !== undefined && ora - fus > Number(dorita.split(':')[0]) * 60 + Number(dorita.split(':')[1]) + 5;
            return (
              <div key={k}>
                {drum(precedent, k)}
                <div class="card oprire">
                  <div class="row">
                    <strong class="ora-oprire">{ora === undefined ? '—' : oraDin(ora - fus)}</strong>
                    <span class="grow">
                      Ajungi la adresă (ora Ungariei) · {d.nume.join(', ') || 'Fără nume'} · {d.pasageri} pax
                    </span>
                  </div>
                  <span class="muted">{d.adresa}</span>
                  {d.aprox && <span class="chip aprox">⚠ poziție aproximativă (centrul Budapestei)</span>}
                  <Field label="Vreau să ajung acolo la">
                    <input type="time" value={dorita ?? ''} onChange={(e) => void seteazaSosire(k, e.currentTarget.value)} />
                  </Field>
                  {tarziu && <p class="aviz">Cu plecarea aleasă ajungi după ora dorită. Alege o plecare mai devreme sau schimbă ora.</p>}
                  {plan.sosiri?.[k] && (
                    <button class="link" onClick={() => void seteazaPlanSiRecalculeaza({ ...plan, sosiri: Object.fromEntries(Object.entries(plan.sosiri!).filter(([c]) => c !== k)) })}>
                      Revino la ora din rezervare ({d.ora ?? '—'})
                    </button>
                  )}
                  <div class="actiuni">
                    <a class="wa" href={linkNavigatie(d.punct && !d.aprox ? `${d.punct.lat}, ${d.punct.lon}` : d.adresa)} target="_blank" rel="noopener">
                      🧭 Navighează
                    </a>
                  </div>
                </div>
              </div>
            );
          })}

          {alternative.length > 1 && (
            <details>
              <summary>Alte ordini posibile ({alternative.length})</summary>
              <p class="muted">
                Timpul total de condus de acasă până la graniță, cu duratele din plan. Dacă o ordine ți se pare mai bună decât cea aleasă, o poți folosi: duratele se recalculează pentru ea.
              </p>
              {alternative.map((alt) => {
                const curenta = alt.ordine.join('|') === plan.opriri.map((o) => o.cheie).join('|');
                const nume = (k: string) => (plan.opriri.find((o) => o.cheie === k)?.adresa ?? k).split(',')[0];
                return (
                  <div class="card" key={alt.ordine.join('|')}>
                    <p>{alt.ordine.map(nume).join(' → ')}</p>
                    <p class="muted">
                      {alt.total} min{alt.total > alternative[0].total ? ` (+${alt.total - alternative[0].total} față de cea mai rapidă)` : ' (cea mai rapidă)'}
                      {curenta ? ' · ordinea curentă' : ''}
                    </p>
                    {!curenta && (
                      <button disabled={lucreaza} onClick={() => seteazaOrdine(alt.ordine.map((k) => plan.opriri.find((o) => o.cheie === k)!))}>
                        Folosește această ordine
                      </button>
                    )}
                  </div>
                );
              })}
            </details>
          )}

          <ButonCircuit plan={plan} rezervari={ale} />
        </>
      )}
      {alegePentru && plan?.opriri.find((o) => o.cheie === alegePentru) && (
        <AlegePozitie
          adresa={plan.opriri.find((o) => o.cheie === alegePentru)!.adresa}
          onAlege={(p, e) => void alegePozitia(alegePentru, p, e)}
          onClose={() => setAlegePentru(undefined)}
        />
      )}
    </Screen>
  );
}
