// Construiește planul de preluare: găsește punctele, calculează duratele și ordinea.
import { distantaKm, type Loc } from './localitati';
import * as ors from './ors';
import * as tomtom from './tomtom';
import {
  ACASA, AEROPORT, AEROPORT_BUD, GRANITA, START, centruLocalitate, cheiePereche, estimeaza, interogari, localitateDin, opririDinRezervari, ordineOptima, stradaSiNumar,
} from './ruta';
import type { OprirePlan, PlanPreluare, PlanRetur, Punct, Rezervare, Setari } from './types';

const MINIM_NESIGUR = 10;
const MAXIM_KM = 30;

type SetariRuta = Pick<Setari, 'orsCheie' | 'tomtomCheie' | 'adresaPornire' | 'punctGranita'>;

/** Serviciul de rute folosit: TomTom dacă are cheie, altfel openrouteservice, altfel doar estimări. */
interface Serviciu {
  nume: 'tomtom' | 'ors';
  cheie: string;
  cautaAdresa: typeof ors.cautaAdresa;
  matrice: typeof ors.matrice;
}

function serviciul(setari: SetariRuta): Serviciu | undefined {
  if (setari.tomtomCheie?.trim()) return { nume: 'tomtom', cheie: setari.tomtomCheie.trim(), ...tomtom };
  if (setari.orsCheie.trim()) return { nume: 'ors', cheie: setari.orsCheie.trim(), ...ors };
  return undefined;
}

/** Punctul unei adrese: pe hartă dacă se poate, altfel centrul localității (marcat aproximativ). */
async function localizeaza(
  adresa: string,
  serviciu: Serviciu | undefined,
  baza: Loc[],
): Promise<{ punct: Punct; aprox: boolean; gasit?: string }> {
  const localitate = localitateDin(adresa, baza);
  const centru = centruLocalitate(localitate, baza);
  const { strada } = stradaSiNumar(adresa, localitate);
  // Fără nume de stradă („Bucovat 56") nu are ce căuta: rămâne centrul satului.
  let gasit = serviciu && strada ? await serviciu.cautaAdresa(interogari(adresa, localitate), localitate, strada, serviciu.cheie) : undefined;
  // Un rezultat departe de localitate e o confuzie de nume.
  if (gasit && centru && distantaKm(gasit, centru) > MAXIM_KM) gasit = undefined;
  if (gasit?.precis) return { punct: { lat: gasit.lat, lon: gasit.lon }, aprox: false, gasit: gasit.eticheta };
  // Un cartier sau un nume necunoscut cade pe centrul Timișoarei, marcat aproximativ.
  const punct = gasit ?? centru ?? centruLocalitate('Timisoara', baza);
  if (!punct) throw new Error(`Nu am găsit pe hartă: „${adresa}”. Corectează adresa în rezervare sau în Setări.`);
  return { punct: { lat: punct.lat, lon: punct.lon }, aprox: true, gasit: gasit?.eticheta };
}

/**
 * Fără cheie, duratele sunt estimate din distanțe. Corecțiile scrise de șofer și ora de ieșire se păstrează.
 * Adresele găsite deja nu se mai caută.
 */
export async function planifica(
  rezervari: Rezervare[],
  setari: SetariRuta,
  baza: Loc[],
  vechi?: PlanPreluare,
): Promise<PlanPreluare> {
  const serviciu = serviciul(setari);
  // Adresele găsite cu alt serviciu se caută din nou: alt serviciu, alte coordonate.
  const pastrez = vechi && vechi.sursa === serviciu?.nume;
  const opriri: OprirePlan[] = [];
  for (const o of opririDinRezervari(rezervari)) {
    const stiuta = pastrez ? vechi?.opriri.find((x) => x.cheie === o.cheie) : undefined;
    if (stiuta?.punct && !stiuta.aprox) opriri.push({ ...o, punct: stiuta.punct, aprox: false, gasit: stiuta.gasit });
    else opriri.push({ ...o, ...(await localizeaza(o.adresa, serviciu, baza)) });
  }
  if (!opriri.length) throw new Error('Nicio rezervare de dus cu adresă de preluare.');

  const start = await localizeaza(setari.adresaPornire || 'Timisoara', serviciu, baza);
  const granita = await localizeaza(setari.punctGranita || 'Nadlac', serviciu, baza);
  const chei = [START, ...opriri.map((o) => o.cheie), GRANITA, AEROPORT];
  const puncte = [start.punct, ...opriri.map((o) => o.punct!), granita.punct, AEROPORT_BUD];
  const m = serviciu ? await serviciu.matrice(puncte, serviciu.cheie) : undefined;

  // Plecarea sau o preluare cu poziție nesigură.
  const nesigur = [start.aprox, ...opriri.map((o) => !!o.aprox), false, false];
  const durate: Record<string, number> = {};
  chei.forEach((a, i) =>
    chei.forEach((b, j) => {
      if (i === j) return;
      const min = m?.[i][j] ?? estimeaza(puncte[i], puncte[j]);
      // Între puncte nesigure serviciul poate spune „0 minute" (ambele în centrul localității): las o rezervă.
      durate[cheiePereche(a, b)] = nesigur[i] || nesigur[j] ? Math.max(MINIM_NESIGUR, min) : min;
    }),
  );
  const corectii = vechi?.corectii ?? {};
  const cost = (a: string, b: string) => corectii[cheiePereche(a, b)] ?? durate[cheiePereche(a, b)];
  const ordine = ordineOptima(opriri.map((o) => o.cheie), cost);

  return {
    opriri: ordine.map((k) => opriri.find((o) => o.cheie === k)!),
    durate,
    corectii,
    zbor: vechi?.zbor,
    estimat: !serviciu,
    sursa: serviciu?.nume,
    startAprox: start.aprox,
    startGasit: start.gasit,
  };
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
    if (stiuta?.punct && !stiuta.aprox) opriri.push({ ...o, punct: stiuta.punct, aprox: false, gasit: stiuta.gasit });
    else opriri.push({ ...o, ...(await localizeaza(o.adresa, serviciu, baza)) });
  }
  if (!opriri.length) throw new Error('Nicio rezervare de retur cu adresă de lăsare.');

  const acasa = await localizeaza(setari.adresaPornire || 'Timisoara', serviciu, baza);
  const chei = [START, ...opriri.map((o) => o.cheie), ACASA];
  const puncte = [AEROPORT_BUD, ...opriri.map((o) => o.punct!), acasa.punct];
  const m = serviciu ? await serviciu.matrice(puncte, serviciu.cheie) : undefined;
  const nesigur = [false, ...opriri.map((o) => !!o.aprox), acasa.aprox];
  const durate: Record<string, number> = {};
  chei.forEach((a, i) =>
    chei.forEach((b, j) => {
      if (i === j) return;
      const min = m?.[i][j] ?? estimeaza(puncte[i], puncte[j]);
      durate[cheiePereche(a, b)] = nesigur[i] || nesigur[j] ? Math.max(MINIM_NESIGUR, min) : min;
    }),
  );
  const ordine = ordineOptima(opriri.map((o) => o.cheie), (a, b) => durate[cheiePereche(a, b)], START, ACASA);
  return { opriri: ordine.map((k) => opriri.find((o) => o.cheie === k)!), durate, estimat: !serviciu, sursa: serviciu?.nume };
}
