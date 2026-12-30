// Construiește planul de preluare: găsește punctele, calculează duratele și ordinea.
import { distantaKm, type Loc } from './localitati';
import { conditiiLa, evalueaza, prognoza, ziua } from './meteo';
import { orarCursa } from './orarcursa';
import { pozitiaCurenta } from './pozitie';
import { rute, type Rute } from './rutare';
import {
  ACASA, AEROPORT, AEROPORT_BUD, GRANITA, START, cheieAdresa, centruLocalitate, cheiePereche, coordonateDin, destinatiiActuale, estimeaza, lantDupaGranita, interogari, localitateDin, opririDinRezervari, ordineOptima, stradaSiNumar,
} from './ruta';
import type { Cursa, OprirePlan, PlanPreluare, PlanRetur, Punct, Rezervare, Setari } from './types';

const MINIM_NESIGUR = 10;
const MAXIM_KM = 30;

type SetariRuta = Pick<Setari, 'orsCheie' | 'tomtomCheie' | 'mapboxCheie' | 'pozitiiAdrese' | 'adresaPornire' | 'punctGranita' | 'pornireDinLocatie' | 'pornireRetur' | 'adresaPornireRetur'>;
type SetariOrar = SetariRuta & Pick<Setari, 'diferentaFusOre' | 'oreInainteZbor' | 'minutePreluare' | 'minuteGranita' | 'meteoActiv' | 'meteoPrudenta'>;

/** Serviciile de rute (TomTom, Mapbox, openrouteservice) care lucrează împreună; fără nicio cheie, doar estimări. */
type Serviciu = Rute;

/** Adaugă în plan ce nu a mers la servicii (cotă epuizată, eroare) și s-a ocolit. */
function cuAvertizari<T extends PlanPreluare | PlanRetur>(plan: T, serviciu?: Serviciu): T {
  return serviciu?.probleme.size ? { ...plan, avertizari: [...serviciu.probleme] } : { ...plan, avertizari: undefined };
}

/**
 * Punctul de plecare al drumului de preluare: locația curentă a telefonului; dacă nu e disponibilă (permisiune refuzată, fără GPS)
 * sau e dezactivată în Setări, adresa de acolo (sau centrul Timișoarei).
 */
async function punctPornire(setari: SetariRuta, serviciu: Serviciu | undefined, baza: Loc[], pozitie: () => Promise<Punct | undefined> = pozitiaCurenta) {
  if (setari.pornireDinLocatie !== false) {
    const p = await pozitie();
    if (p) return { punct: p, aprox: false, gasit: 'locația curentă' };
  }
  return localizeaza(setari.adresaPornire || 'Timisoara', serviciu, baza);
}

/** De unde pornește drumul de retur: aeroportul (implicit), locația curentă sau o adresă fixă din Setări. Ce nu e disponibil cade pe aeroport. */
export async function punctPornireRetur(setari: SetariRuta, serviciu: Serviciu | undefined, baza: Loc[], pozitie: () => Promise<Punct | undefined> = pozitiaCurenta): Promise<{ punct: Punct; aprox: boolean }> {
  const mod = setari.pornireRetur ?? 'aeroport';
  if (mod === 'locatie') {
    const p = await pozitie();
    if (p) return { punct: p, aprox: false };
  }
  if (mod === 'adresa' && setari.adresaPornireRetur?.trim()) {
    const l = await localizeaza(setari.adresaPornireRetur.trim(), serviciu, baza);
    return { punct: l.punct, aprox: l.aprox };
  }
  return { punct: AEROPORT_BUD, aprox: false };
}

const serviciul = (setari: SetariRuta): Serviciu | undefined => rute(setari);

/** Punctul unei adrese: pe hartă dacă se poate, altfel centrul localității (marcat aproximativ). */
async function localizeaza(
  adresa: string,
  serviciu: Serviciu | undefined,
  baza: Loc[],
  memorate?: Setari['pozitiiAdrese'],
): Promise<{ punct: Punct; aprox: boolean; gasit?: string; ales?: boolean }> {
  // O poziție aleasă de șofer pentru această adresă are prioritate.
  const aleasa = memorate?.[cheieAdresa(adresa)];
  if (aleasa) return { punct: { lat: aleasa.lat, lon: aleasa.lon }, aprox: false, gasit: aleasa.eticheta, ales: true };
  const localitate = localitateDin(adresa, baza);
  const centru = centruLocalitate(localitate, baza);
  // Coordonate, link Google Maps sau Plus Code în loc de adresă: poziția e deja știută, exactă (codul scurt se completează cu localitatea).
  const coordonate = coordonateDin(adresa, centru);
  if (coordonate) return { punct: coordonate, aprox: false, gasit: 'Coordonate din adresă' };
  const { strada } = stradaSiNumar(adresa, localitate);
  // Fără nume de stradă („Bucovat 56") nu are ce căuta: rămâne centrul satului.
  let gasit = serviciu && strada ? await serviciu.cautaAdresa(interogari(adresa, localitate), localitate, strada) : undefined;
  // Un rezultat departe de localitate e o confuzie de nume.
  if (gasit && centru && distantaKm(gasit, centru) > MAXIM_KM) gasit = undefined;
  if (gasit?.precis) return { punct: { lat: gasit.lat, lon: gasit.lon }, aprox: false, gasit: gasit.eticheta };
  // Un cartier sau un nume necunoscut cade pe centrul Timișoarei, marcat aproximativ.
  const punct = gasit ?? centru ?? centruLocalitate('Timisoara', baza);
  if (!punct) throw new Error(`Nu am găsit pe hartă: „${adresa}”. Corectează adresa în rezervare sau în Setări.`);
  return { punct: { lat: punct.lat, lon: punct.lon }, aprox: true, gasit: gasit?.eticheta };
}

const CENTRU_BUDAPESTA: Punct = { lat: 47.4979, lon: 19.0402 };

/** Punctul unei adrese din Ungaria (hotel, adresă de destinație): căutată în Budapesta; fără rezultat, centrul Budapestei, marcat aproximativ. */
async function localizeazaUngaria(
  adresa: string,
  serviciu: Serviciu | undefined,
  memorate?: Setari['pozitiiAdrese'],
): Promise<{ punct: Punct; aprox: boolean; gasit?: string; ales?: boolean }> {
  const aleasa = memorate?.[cheieAdresa(adresa)];
  if (aleasa) return { punct: { lat: aleasa.lat, lon: aleasa.lon }, aprox: false, gasit: aleasa.eticheta, ales: true };
  const coordonate = coordonateDin(adresa);
  if (coordonate) return { punct: coordonate, aprox: false, gasit: 'Coordonate din adresă' };
  const { strada } = stradaSiNumar(adresa, 'Budapest');
  const gasit = serviciu ? await serviciu.cautaAdresa(interogari(adresa, 'Budapest'), 'Budapest', strada || adresa).catch(() => undefined) : undefined;
  // Un rezultat departe de Budapesta e o confuzie de nume.
  const bun = gasit && distantaKm(gasit, CENTRU_BUDAPESTA) <= 60 ? gasit : undefined;
  if (bun?.precis) return { punct: { lat: bun.lat, lon: bun.lon }, aprox: false, gasit: bun.eticheta };
  const punct = bun ?? CENTRU_BUDAPESTA;
  return { punct: { lat: punct.lat, lon: punct.lon }, aprox: true, gasit: bun?.eticheta };
}

/**
 * Fără cheie, duratele sunt estimate din distanțe. Corecțiile scrise de șofer și ora de ieșire se păstrează.
 * Adresele găsite deja nu se mai caută.
 */
export async function planifica(
  rezervari: Rezervare[],
  setari: SetariOrar,
  baza: Loc[],
  vechi?: PlanPreluare,
  cursa?: Cursa,
): Promise<PlanPreluare> {
  const serviciu = serviciul(setari);
  // Adresele găsite cu alt serviciu se caută din nou: alt serviciu, alte coordonate.
  const pastrez = vechi && vechi.sursa === serviciu?.nume;
  const opriri: OprirePlan[] = [];
  for (const o of opririDinRezervari(rezervari)) {
    const stiuta = pastrez ? vechi?.opriri.find((x) => x.cheie === o.cheie) : undefined;
    if (!setari.pozitiiAdrese?.[o.cheie] && stiuta?.punct && !stiuta.aprox) opriri.push({ ...o, punct: stiuta.punct, aprox: false, gasit: stiuta.gasit });
    else opriri.push({ ...o, ...(await localizeaza(o.adresa, serviciu, baza, setari.pozitiiAdrese)) });
  }
  if (!opriri.length) throw new Error('Nicio rezervare de dus cu adresă de preluare.');
  // Adresele de destinație (hotel în loc de aeroport): se caută în Budapesta.
  const destinatii: OprirePlan[] = [];
  for (const o of destinatiiActuale({ sosiri: vechi?.sosiri }, rezervari)) {
    const stiuta = pastrez ? vechi?.destinatii?.find((x) => x.cheie === o.cheie) : undefined;
    if (!setari.pozitiiAdrese?.[o.cheie] && stiuta?.punct && !stiuta.aprox) destinatii.push({ ...o, punct: stiuta.punct, aprox: false, gasit: stiuta.gasit });
    else destinatii.push({ ...o, ...(await localizeazaUngaria(o.adresa, serviciu, setari.pozitiiAdrese)) });
  }

  const start = await punctPornire(setari, serviciu, baza);
  const granita = await localizeaza(setari.punctGranita || 'Nadlac', serviciu, baza);
  const chei = [START, ...opriri.map((o) => o.cheie), GRANITA, AEROPORT, ...destinatii.map((o) => o.cheie)];
  const puncte = [start.punct, ...opriri.map((o) => o.punct!), granita.punct, AEROPORT_BUD, ...destinatii.map((o) => o.punct!)];
  const m = serviciu ? await serviciu.matrice(puncte).catch(() => undefined) : undefined;

  // Plecarea, o preluare sau o destinație cu poziție nesigură.
  const nesigur = [start.aprox, ...opriri.map((o) => !!o.aprox), false, false, ...destinatii.map((o) => !!o.aprox)];
  const construiesteDurate = (matrita?: (number | null)[][]) => {
    const d: Record<string, number> = {};
    chei.forEach((a, i) =>
      chei.forEach((b, j) => {
        if (i === j) return;
        const min = matrita?.[i][j] ?? estimeaza(puncte[i], puncte[j]);
        // Între puncte nesigure serviciul poate spune „0 minute" (ambele în centrul localității): las o rezervă.
        d[cheiePereche(a, b)] = nesigur[i] || nesigur[j] ? Math.max(MINIM_NESIGUR, min) : min;
      }),
    );
    return d;
  };
  let durate = construiesteDurate(m);
  const corectii = vechi?.corectii ?? {};
  const cheiOpriri = opriri.map((o) => o.cheie);
  const alege = (d: Record<string, number>) => ordineOptima(cheiOpriri, (a, b) => corectii[cheiePereche(a, b)] ?? d[cheiePereche(a, b)]);
  let ordine = alege(durate);

  // Ordinea se alege cu traficul de la ora preluărilor (centrul e lent dimineața), nu cu media zilei.
  if (serviciu?.traficPrezis && cursa && /^\d{4}-\d{2}-\d{2}$/.test(cursa.data)) {
    try {
      const provizoriu: PlanPreluare = { opriri: ordine.map((k) => opriri.find((o) => o.cheie === k)!), durate, corectii, zbor: vechi?.zbor, plecare: vechi?.plecare, estimat: false, destinatii, adreseDupaAeroport: vechi?.adreseDupaAeroport, sosiri: vechi?.sosiri };
      const prima = orarCursa({ ...cursa, plan: provizoriu }, rezervari, setari).orar?.opriri[0]?.ora;
      if (prima !== undefined) {
        const [an, luna, zi] = cursa.data.split('-').map(Number);
        const ms = new Date(an, luna - 1, zi, 0, Math.round(prima)).getTime();
        const prezisa = await serviciu.matriceLa(puncte, ms <= Date.now() ? 'acum' : { dateTime: localIso(ms) });
        durate = construiesteDurate(prezisa);
        ordine = alege(durate);
      }
    } catch {
      /* rămâne ordinea după durata obișnuită */
    }
  }

  const plan: PlanPreluare = {
    opriri: ordine.map((k) => opriri.find((o) => o.cheie === k)!),
    durate,
    corectii,
    zbor: vechi?.zbor,
    plecare: vechi?.plecare,
    destinatii: destinatii.length ? destinatii : undefined,
    adreseDupaAeroport: vechi?.adreseDupaAeroport,
    sosiri: vechi?.sosiri,
    estimat: !serviciu || !m,
    sursa: serviciu?.nume,
    startAprox: start.aprox,
    startGasit: start.gasit,
    start: start.punct,
    granita: granita.punct,
    baza: durate,
  };
  if (!cursa) return plan;
  const coord: Record<string, Punct> = { [START]: start.punct, [GRANITA]: granita.punct, [AEROPORT]: AEROPORT_BUD };
  opriri.forEach((o) => (coord[o.cheie] = o.punct!));
  destinatii.forEach((o) => (coord[o.cheie] = o.punct!));
  return cuAvertizari(await rafineaza(plan, coord, cursa, rezervari, setari, serviciu), serviciu);
}

/**
 * Recalculează duratele (trafic prezis și meteo) pentru ordinea opririlor din plan, fără să o schimbe și fără să caute din nou adresele.
 * Se folosește după ce șoferul mută o oprire: duratele noilor porțiuni se calculează pentru orele lor.
 */
export async function reaplica(plan: PlanPreluare, rezervari: Rezervare[], setari: SetariOrar, baza: Loc[], cursa: Cursa): Promise<PlanPreluare> {
  const serviciu = serviciul(setari);
  // Locația de acum (șoferul poate fi deja pe drum); fără ea, punctul din plan sau adresa din Setări.
  const start = (setari.pornireDinLocatie !== false ? await pozitiaCurenta() : undefined) ?? plan.start ?? (await localizeaza(setari.adresaPornire || 'Timisoara', serviciu, baza)).punct;
  const granita = plan.granita ?? (await localizeaza(setari.punctGranita || 'Nadlac', serviciu, baza)).punct;
  const coord: Record<string, Punct> = { [START]: start, [GRANITA]: granita, [AEROPORT]: AEROPORT_BUD };
  for (const o of plan.opriri) if (o.punct) coord[o.cheie] = o.punct;
  // Adresele de destinație se reordonează după orele dorite (care pot fi schimbate între timp).
  const destinatii = plan.destinatii?.length ? destinatiiActuale(plan, rezervari) : undefined;
  if (destinatii) {
    plan = { ...plan, destinatii };
    for (const o of destinatii) if (o.punct) coord[o.cheie] = o.punct;
  }
  const obisnuite = plan.baza ?? plan.durate;
  // Pleacă de la duratele obișnuite: cele din plan pot include deja meteo pentru ordinea veche.
  return cuAvertizari(await rafineaza({ ...plan, durate: obisnuite, baza: obisnuite, start, granita, meteo: undefined }, coord, { ...cursa, plan }, rezervari, setari, serviciu), serviciu);
}

/** „2026-12-08T08:25:00" — ora locală, fără fus: TomTom o ia ca ora de la origine. */
function localIso(ms: number): string {
  const d = new Date(ms);
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:00`;
}

/**
 * Duratele pentru ora la care se face fiecare porțiune: trafic prezis (TomTom) și meteo (Open-Meteo).
 * Orele depind de durate și durata de ora la care pleci, deci se repetă de două ori. Porțiunile deja începute (ora a trecut)
 * folosesc traficul live, care include deja vremea, deci nu li se mai adaugă meteo. Dacă ceva eșuează, rămân duratele obișnuite.
 */
export async function rafineaza(
  plan: PlanPreluare,
  coord: Record<string, Punct>,
  cursa: Cursa,
  rezervari: Rezervare[],
  setari: SetariOrar,
  serviciu: Serviciu | undefined,
): Promise<PlanPreluare> {
  const cuTraficPrezis = !!serviciu?.traficPrezis;
  if ((!cuTraficPrezis && !setari.meteoActiv) || !/^\d{4}-\d{2}-\d{2}$/.test(cursa.data)) return plan;
  const [an, luna, zi] = cursa.data.split('-').map(Number);
  const moment = (min: number) => new Date(an, luna - 1, zi, 0, Math.round(min)).getTime();
  const seq = [START, ...plan.opriri.map((o) => o.cheie), GRANITA, ...lantDupaGranita(plan)];
  const baza = plan.durate;
  const aprox = new Set(plan.opriri.filter((o) => o.aprox).map((o) => o.cheie));
  if (plan.startAprox) aprox.add(START);
  const acum = Date.now();

  let curent = plan;
  for (let pas = 0; pas < 2; pas++) {
    const orar = orarCursa({ ...cursa, plan: curent }, rezervari, setari).orar;
    if (!orar) return curent;
    // Când pleci din fiecare punct: de acasă, după fiecare preluare, din graniță.
    const plecari = [orar.plecare, ...orar.opriri.map((o) => o.ora + setari.minutePreluare), orar.iesire, ...orar.dupa.slice(0, -1).map((o) => o.ora + setari.minutePreluare)].map(moment);
    const viitoare = plecari.filter((t) => t > acum);
    const zile = viitoare.length ? { dela: ziua(Math.min(...viitoare)), panala: ziua(Math.max(...viitoare) + 6 * 3600_000) } : undefined;
    const durate = { ...curent.durate };
    const meteo: NonNullable<PlanPreluare['meteo']> = {};
    for (let k = 0; k < seq.length - 1; k++) {
      const [a, b] = [seq[k], seq[k + 1]];
      const cheie = cheiePereche(a, b);
      const plecare = plecari[k];
      const trecut = plecare <= acum;
      let min = baza[cheie];
      if (cuTraficPrezis) {
        try {
          const d = await serviciu!.durataLa(coord[a], coord[b], trecut ? 'acum' : { dateTime: localIso(plecare) });
          if (d !== null) min = d;
        } catch {
          /* rămâne durata obișnuită */
        }
      }
      let factor = 0;
      if (setari.meteoActiv && !trecut && zile) {
        const [pa, pb] = await Promise.all([prognoza(coord[a], zile.dela, zile.panala), prognoza(coord[b], zile.dela, zile.panala)]);
        const ca = conditiiLa(pa, plecare);
        const cb = conditiiLa(pb, plecare + min * 60_000);
        const ef = [ca && evalueaza(ca, setari.meteoPrudenta), cb && evalueaza(cb, setari.meteoPrudenta)].filter((x) => !!x);
        const cel = ef.sort((x, y) => y.factor - x.factor)[0];
        if (cel?.factor) {
          factor = cel.factor;
          meteo[cheie] = { factor, motiv: cel.motiv, normal: min };
        }
      }
      const final = Math.round(min * (1 + factor));
      durate[cheie] = aprox.has(a) || aprox.has(b) ? Math.max(MINIM_NESIGUR, final) : final;
    }
    curent = { ...curent, durate, meteo, traficPrezis: cuTraficPrezis };
  }
  return curent;
}

/**
 * Ordinea cea mai rapidă la retur: pornești de la aeroportul din Budapesta, lași pasagerii la toate adresele și ajungi acasă.
 * Duratele (cu trafic, la TomTom) arată pe unde e mai bine să intri și să ieși dintr-un oraș cu mai multe adrese.
 */
export async function planificaRetur(rezervari: Rezervare[], setari: SetariRuta, baza: Loc[], vechi?: PlanRetur): Promise<PlanRetur> {
  const serviciu = serviciul(setari);
  const pastrez = vechi && vechi.sursa === serviciu?.nume;
  const opriri: OprirePlan[] = [];
  for (const o of opririDinRezervari(rezervari, 'retur')) {
    const stiuta = pastrez ? vechi?.opriri.find((x) => x.cheie === o.cheie) : undefined;
    if (!setari.pozitiiAdrese?.[o.cheie] && stiuta?.punct && !stiuta.aprox) opriri.push({ ...o, punct: stiuta.punct, aprox: false, gasit: stiuta.gasit });
    else opriri.push({ ...o, ...(await localizeaza(o.adresa, serviciu, baza, setari.pozitiiAdrese)) });
  }
  if (!opriri.length) throw new Error('Nicio rezervare de retur cu adresă de lăsare.');

  const acasa = await localizeaza(setari.adresaPornire || 'Timisoara', serviciu, baza);
  const chei = [START, ...opriri.map((o) => o.cheie), ACASA];
  const plecare = await punctPornireRetur(setari, serviciu, baza);
  const puncte = [plecare.punct, ...opriri.map((o) => o.punct!), acasa.punct];
  const m = serviciu ? await serviciu.matrice(puncte).catch(() => undefined) : undefined;
  const nesigur = [plecare.aprox, ...opriri.map((o) => !!o.aprox), acasa.aprox];
  const durate: Record<string, number> = {};
  chei.forEach((a, i) =>
    chei.forEach((b, j) => {
      if (i === j) return;
      const min = m?.[i][j] ?? estimeaza(puncte[i], puncte[j]);
      durate[cheiePereche(a, b)] = nesigur[i] || nesigur[j] ? Math.max(MINIM_NESIGUR, min) : min;
    }),
  );
  const ordine = ordineOptima(opriri.map((o) => o.cheie), (a, b) => durate[cheiePereche(a, b)], START, ACASA);
  return cuAvertizari({ opriri: ordine.map((k) => opriri.find((o) => o.cheie === k)!), durate, estimat: !serviciu || !m, sursa: serviciu?.nume }, serviciu);
}

/** Rezultatele posibile pentru o adresă (adrese și locuri), ca șoferul să aleagă poziția corectă. */
export async function candidatePozitie(adresa: string, setari: SetariRuta, baza: Loc[]) {
  const serviciu = serviciul(setari);
  if (!serviciu) throw new Error('Pentru lista de rezultate e nevoie de o cheie TomTom (Setări → Chei).');
  const localitate = localitateDin(adresa, baza);
  const { strada } = stradaSiNumar(adresa, localitate);
  return serviciu.candidate(interogari(adresa, localitate), localitate, strada || adresa);
}
