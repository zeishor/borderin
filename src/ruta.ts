import { gaseste, distantaKm, type Loc } from './localitati';
import { esteZbor } from './ore';
import { norm } from './preturi';
import type { PlanPreluare, OprirePlan, Punct, Rezervare } from './types';

/** Cheile punctelor fixe din plan; opririle au drept cheie adresa normalizată. */
export const START = 'start';
export const GRANITA = 'granita';
export const AEROPORT = 'aeroport';
/** Capătul circuitului de retur: unde te întorci (punctul de plecare din Setări). */
export const ACASA = 'acasa';
/** Aeroportul Budapest Liszt Ferenc, terminalul 2. */
export const AEROPORT_BUD: Punct = { lat: 47.4329, lon: 19.2611 };

const STRADA = /\b(str\.?|strada|b-?dul\.?|bd\.?|bulevardul|calea|cal\.|aleea|al\.|pia[tț]a|p-?[tț]a|splaiul|spl\.|intrarea|intr\.|[sș]oseaua|[sș]os\.|drumul|bl\.?|blocul|nr\.?)(?=\s|\.|\d|$)/i;

/**
 * Adresa curățată de ce adaugă Google Maps sau o copiere din altă aplicație și încurcă căutarea: cod poștal, țară, „Județul …",
 * Plus Code, observații în paranteză, părți repetate („Arad, Arad").
 */
export function curata(adresa: string): string {
  const faraPlus = adresa.replace(/\([^)]*\)/g, ' ').replace(/(^|[\s,])[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?=[\s,]|$)/g, '$1');
  const parti = faraPlus
    .split(',')
    .map((p) => p.replace(/(?<!\d)\d{6}(?!\d)/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((p) => p && !/^(rom[aâ]nia|ro)$/i.test(p) && !/^(jude[tț]ul|jude[tț]|jud\.?)\s+/i.test(p));
  return parti.filter((p, i) => i === 0 || norm(p) !== norm(parti[i - 1])).join(', ');
}

/** Drumul județean, național sau comunal din adresă („DJ 592" → „DJ592"), dacă e scris. */
export function drumDin(adresa: string): string | undefined {
  const m = adresa.match(/(?<![\p{L}\d])(DJ|DN|DC|DE)\s?(\d{1,4}[A-Z]?)(?![\p{L}\d])/iu);
  return m ? `${m[1].toUpperCase()}${m[2].toUpperCase()}` : undefined;
}

const OLC = '23456789CFGHJMPQRVWX';
const OLC_REZ = [20, 1, 0.05, 0.0025, 0.000125];

/** Centrul zonei unui Plus Code complet (ex. „8FVC9G8F+6X"). */
function decodeOlc(cod: string): Punct | undefined {
  const c = cod.toUpperCase().replace('+', '');
  if (c.length < 8) return undefined;
  let lat = -90;
  let lon = -180;
  let rez = 0;
  for (let i = 0; i < Math.min(c.length, 10) / 2; i++) {
    const la = OLC.indexOf(c[2 * i]);
    const lo = OLC.indexOf(c[2 * i + 1]);
    if (la < 0 || lo < 0) return undefined;
    rez = OLC_REZ[i];
    lat += la * rez;
    lon += lo * rez;
  }
  return { lat: lat + rez / 2, lon: lon + rez / 2 };
}

/** Primele 8 caractere ale Plus Code-ului unui punct (zona de ~14 m), folosite ca prefix pentru un cod scurt. */
function encodeOlc8(p: Punct): string {
  let lat = Math.min(Math.max(p.lat, -90), 90) + 90;
  let lon = (((p.lon + 180) % 360) + 360) % 360;
  let cod = '';
  for (let i = 0; i < 4; i++) {
    const la = Math.min(19, Math.floor(lat / OLC_REZ[i] + 1e-9));
    const lo = Math.min(19, Math.floor(lon / OLC_REZ[i] + 1e-9));
    cod += OLC[la] + OLC[lo];
    lat -= la * OLC_REZ[i];
    lon -= lo * OLC_REZ[i];
  }
  return cod;
}

/**
 * Plus Code-ul din Google Maps: complet („8FVC9G8F+6X") sau scurt („9G8F+6X Moșnița Nouă"); cel scurt are nevoie de un punct
 * de referință din apropiere (centrul localității) ca să se știe ce zonă e.
 */
export function plusCode(text: string, referinta?: Punct): Punct | undefined {
  const m = text.toUpperCase().match(/(?<![23456789CFGHJMPQRVWX+])([23456789CFGHJMPQRVWX]{2,8})\+([23456789CFGHJMPQRVWX]{2,3})?(?![23456789CFGHJMPQRVWX])/);
  if (!m) return undefined;
  const inainte = m[1];
  if (inainte.length === 8) {
    const centru = decodeOlc(`${inainte}+${m[2] ?? '22'}`);
    return centru && plauzibil(centru.lat, centru.lon);
  }
  if (!referinta || inainte.length % 2 || inainte.length < 4 || !m[2]) return undefined;
  const pad = 8 - inainte.length;
  const zona = decodeOlc(encodeOlc8(referinta).slice(0, pad) + inainte + m[2]);
  if (!zona) return undefined;
  const rez = 20 ** (2 - pad / 2);
  let { lat, lon } = zona;
  if (referinta.lat + rez / 2 < lat && lat - rez >= -90) lat -= rez;
  else if (referinta.lat - rez / 2 > lat && lat + rez <= 90) lat += rez;
  if (referinta.lon + rez / 2 < lon) lon -= rez;
  else if (referinta.lon - rez / 2 > lon) lon += rez;
  return plauzibil(lat, lon);
}

const intre = (x: number, a: number, b: number) => x >= a && x <= b;
const plauzibil = (lat: number, lon: number): Punct | undefined => (intre(lat, 40, 52) && intre(lon, 14, 32) ? { lat, lon } : undefined);

/**
 * Coordonate scrise în loc de adresă: „45.7537, 21.2257", grade-minute-secunde din Google Maps sau un link Google Maps
 * (…/@45.75,21.22,17z, !3d…!4d…, ?q=45.75,21.22). Linkurile scurte (maps.app.goo.gl) nu se pot citi fără internet-ul lor.
 */
export function coordonateDin(text: string, referinta?: Punct): Punct | undefined {
  const t = text.trim();
  const link =
    t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/) ??
    t.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) ??
    t.match(/[?&](?:q|ll|query|destination|daddr)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i);
  if (link) return plauzibil(Number(link[1]), Number(link[2]));
  const dms = t.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*([\d.]+)["″]?\s*N[\s,;]*(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.]+)["″]?\s*E/i);
  if (dms) return plauzibil(Number(dms[1]) + Number(dms[2]) / 60 + Number(dms[3]) / 3600, Number(dms[4]) + Number(dms[5]) / 60 + Number(dms[6]) / 3600);
  const simple = t.match(/^(-?\d{1,2}\.\d{3,})\s*[,;]?\s+(-?\d{1,3}\.\d{3,})$/) ?? t.match(/^(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})$/);
  if (simple) return plauzibil(Number(simple[1]), Number(simple[2]));
  return plusCode(t, referinta);
}

export const cheieAdresa = (adresa: string) => norm(adresa).replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Opririle unei curse, una pe adresă (pasagerii de la aceeași adresă se adună): preluările de la dus
 * sau, la retur, lăsările (preluarea de la retur e aeroportul, de unde pleci).
 */
export function opririDinRezervari(rezervari: Rezervare[], directie: 'dus' | 'retur' = 'dus'): OprirePlan[] {
  const opriri = new Map<string, OprirePlan>();
  for (const r of rezervari) {
    if (r.directie !== directie) continue;
    const parti = ((directie === 'dus' ? r.preluare : r.lasare) ?? '').split(/\s+\+\s+/).filter((p) => p.trim());
    for (const parte of parti) {
      const grup = parte.match(/\((\d+)\s*pax\)\s*$/i);
      // Fără numele sau numărul de pasageri din paranteza de la sfârșit.
      const adresa = parte.replace(/\s*\([^()]*\)\s*$/, '').trim();
      const cheie = cheieAdresa(adresa);
      if (!cheie || /^aeroport/.test(cheie)) continue;
      const pasageri = grup ? Number(grup[1]) : parti.length === 1 ? r.pasageri : 1;
      const existenta = opriri.get(cheie);
      if (existenta) {
        existenta.pasageri += pasageri;
        if (r.nume && !existenta.nume.includes(r.nume)) existenta.nume.push(r.nume);
      } else {
        opriri.set(cheie, { cheie, adresa, nume: r.nume ? [r.nume] : [], telefon: r.telefoane[0]?.numar, pasageri });
      }
    }
  }
  return [...opriri.values()];
}

/** Localitatea unei adrese („Ghiroda, str …" sau „Pecica str. 505"); fără una recunoscută, Timișoara. */
export function localitateDin(adresaBruta: string, baza: Loc[]): string {
  const adresa = curata(adresaBruta);
  const parti = adresa.replace(/\([^)]*\)/g, '').split(',');
  const parteaCandidat = (parte: string) => {
    const strada = parte.search(STRADA);
    return { strada, candidat: (strada >= 0 ? parte.slice(0, strada) : parte).trim() };
  };
  // 1. „Bucovat 56": prima parte e o localitate urmată de număr.
  const prima = parteaCandidat(parti[0] ?? '').candidat;
  const faraNumar = prima.replace(/\s+(nr\.?\s*)?\d.*$/i, '');
  if (faraNumar !== prima && gaseste(faraNumar, baza)) return faraNumar;
  // 2. Prima parte (din ordinea scrisă) care e o localitate din bază: „Strada X 5, Arad", dar și „Petrom, Podgoria, Arad".
  // Dacă sunt mai multe (o zonă cu nume de sat: „Podgoria"), contează cea mai apropiată de Timișoara.
  const dinBaza = parti
    .map((parte) => parteaCandidat(parte).candidat)
    .filter((c) => c && !/\d/.test(c) && gaseste(c, baza))
    .map((c) => ({ c, km: distantaKm(centruLocalitate(c, baza) ?? CENTRU_TIMISOARA, CENTRU_TIMISOARA) }))
    .sort((x, y) => x.km - y.km)[0];
  if (dinBaza) return dinBaza.c;
  // 3. Localitatea lipită de un nume: „MOTELUTU-MOSNITA NOUA", „Podgoria Petrom Arad", „Arad centru" (primele sau ultimele 1–3 cuvinte).
  // Dintre potriviri contează cea mai mare: „Arad centru" e Arad, nu satul Centru.
  for (const parte of parti) {
    if (STRADA.test(parte) || /\d/.test(parte)) continue;
    const cuvinte = parte.split(/[\s\-–/]+/).filter(Boolean);
    const potriviri: { nume: string; pop: number }[] = [];
    for (let n = Math.min(3, cuvinte.length - 1); n >= 1; n--) {
      for (const nume of [cuvinte.slice(-n).join(' '), cuvinte.slice(0, n).join(' ')]) {
        const l = gaseste(nume, baza);
        if (l) potriviri.push({ nume, pop: l.pop });
      }
    }
    const cea = potriviri.sort((x, y) => y.pop - x.pop)[0];
    if (cea) return cea.nume;
  }
  // 4. Prima parte se presupune localitate chiar dacă nu e în bază; fără ea, Timișoara.
  const { strada, candidat } = parteaCandidat(parti[0] ?? '');
  if (candidat && !/\d/.test(candidat) && strada !== 0) return candidat;
  return 'Timisoara';
}

export const CENTRU_TIMISOARA: Punct = { lat: 45.7537, lon: 21.2257 };

/** Dintre localitățile cu același nume, cea mai apropiată de Timișoara (Bucovăț din Timiș, nu din Dolj). */
export function centruLocalitate(nume: string, baza: Loc[]): Loc | undefined {
  const n = norm(nume);
  return baza
    .filter((l) => norm(l.ascii || l.nume) === n || norm(l.nume) === n)
    .sort((a, b) => distantaKm(a, CENTRU_TIMISOARA) - distantaKm(b, CENTRU_TIMISOARA))[0];
}

/** Textul de căutat pe hartă: strada întâi, localitatea la urmă, fără observații în paranteză. */
export function interogare(adresa: string): string {
  const curat = curata(adresa).replace(/\s+/g, ' ').trim();
  const [prima, ...rest] = curat.split(',').map((x) => x.trim()).filter(Boolean);
  if (rest.length && !STRADA.test(prima) && !/\d/.test(prima)) return `${rest.join(', ')}, ${prima}`;
  return curat;
}

/**
 * Strada și numărul dintr-o adresă scrisă de dispecer, fără ce încurcă căutarea pe hartă
 * („nr.", scară, bloc, apartament, observații în paranteză).
 */
export function stradaSiNumar(adresaBruta: string, localitate: string): { strada: string; numar?: string } {
  const adresa = curata(adresaBruta);
  const parti = adresa
    // „12-14": numărul de la început (geocodarea nu cunoaște intervalele).
    .replace(/(\d+[a-z]?)\s*-\s*\d+[a-z]?(?![\p{L}\d])/giu, '$1')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/(?<![\p{L}])(sc(ara)?|bl(oc(ul)?)?|ap(art(ament)?)?|et(aj)?|int(erfon)?)(?![\p{L}])\.?\s*[\p{L}\d]{1,4}(?![\p{L}\d])/giu, ' ')
    .split(',')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    // „Podgoria Petrom Arad", „MOTELUTU-MOSNITA NOUA": localitatea de la sfârșit nu face parte din nume.
    .map((x) => (!STRADA.test(x) && norm(x).endsWith(norm(localitate)) && x.length > localitate.length && /[\s\-–/]/.test(x.charAt(x.length - localitate.length - 1)) ? x.slice(0, x.length - localitate.length).replace(/[\s\-–/]+$/, '') : x))
    // Localitatea, singură sau urmată de un număr, nu face parte din stradă.
    .filter((x) => x && norm(x) !== norm(localitate));
  // „Bucovat 56, …": adresă de sat, numărul vine direct după localitate; restul sunt indicații.
  const dupaSat = parti.map((x) => (norm(x).startsWith(`${norm(localitate)} `) ? x.slice(localitate.length).trim() : ''))[0];
  if (dupaSat && /^(nr\.?\s*)?\d+\s?[a-z]?$/i.test(dupaSat)) {
    const numarSat = dupaSat.replace(/^nr\.?\s*/i, '');
    // Google scrie drumul județean sau național ca stradă („DJ592 470"): cu el geocodarea găsește numărul exact.
    const drum = drumDin(adresaBruta);
    return { strada: drum ?? '', numar: numarSat };
  }
  const iStrada = parti.findIndex((x) => STRADA.test(x) && !/^nr(?![\p{L}])/iu.test(x));
  const i = iStrada >= 0 ? iStrada : 0;
  let strada = parti[i] ?? '';
  // Un loc descris în mai multe părți fără stradă și fără număr („Petrom, Podgoria, Arad"): toate părțile sunt numele lui.
  if (iStrada < 0 && parti.length > 1 && parti.every((p) => !/\d/.test(p))) strada = parti.join(' ');
  if (norm(strada).startsWith(`${norm(localitate)} `)) strada = strada.slice(localitate.length).trim();

  let numar: string | undefined;
  const cuNr = [strada, ...parti.slice(i + 1)].join(', ').match(/(?<![\p{L}])(?:nr|num[aă]rul)(?![\p{L}])\.?\s*(\d+\s?[a-z]?)(?![\p{L}\d])/iu);
  if (cuNr) numar = cuNr[1];
  strada = strada.replace(/(?<![\p{L}])(?:nr|num[aă]rul)(?![\p{L}])\.?.*$/iu, '').trim();
  const laSfarsit = strada.match(/^(.*\p{L}.*?)\s+(\d+\s?[a-z]?)$/iu);
  // „str. 505": numărul e chiar numele străzii.
  if (laSfarsit && !/^(str\.?|strada)$/i.test(laSfarsit[1])) {
    strada = laSfarsit[1];
    numar ??= laSfarsit[2];
  } else numar ??= parti.slice(i + 1).find((x) => /^\d+\s?[a-z]?$/i.test(x));

  strada = strada
    .replace(/^(?:str\.|str(?![\p{L}])|strada(?![\p{L}]))\s*/iu, 'Strada ')
    .replace(/^(?:b-?dul\.?|bd\.?|b-dul)\s*/i, 'Bulevardul ')
    .replace(/^al\.\s*/i, 'Aleea ')
    .replace(/^cal\.\s*/i, 'Calea ')
    .replace(/^p-?[tț]a\.?\s*/i, 'Piața ')
    .replace(/^spl\.\s*/i, 'Splaiul ')
    .replace(/^intr\.\s*/i, 'Intrarea ')
    .replace(/^[sș]os\.\s*/i, 'Șoseaua ')
    .replace(/[\s.-]+$/, '')
    .trim();
  if (strada && !/^(strada|bulevardul|calea|aleea|pia[tț]a|splaiul|intrarea|[sș]oseaua)(?![\p{L}])/iu.test(strada)) strada = `Strada ${strada}`;
  return { strada, numar };
}

/** Variantele de căutare, de la cea mai exactă la cea mai largă. */
export function interogari(adresa: string, localitate: string): string[] {
  const { strada, numar } = stradaSiNumar(adresa, localitate);
  if (!strada) return numar ? [`${localitate} ${numar}`] : [interogare(adresa)];
  const faraPrefix = strada.replace(/^Strada /, '');
  return [
    ...new Set([
      `${strada}${numar ? ` ${numar}` : ''}, ${localitate}`,
      `${faraPrefix}${numar ? ` ${numar}` : ''}, ${localitate}`,
      `${strada}, ${localitate}`,
      // Adresa curățată așa cum e scrisă (de ex. copiată din Google Maps), ultima încercare.
      interogare(adresa),
      // Adresă de sat cu drum și număr: dacă drumul nu e cunoscut, măcar „sat număr".
      ...(numar && /^(DJ|DN|DC|DE)\d/.test(strada) ? [`${localitate} ${numar}`] : []),
    ]),
  ];
}

export const cheiePereche = (a: string, b: string) => `${a}>${b}`;

/** Estimare fără internet, din distanța în linie dreaptă: ocol 30%, 60 km/h (90 pe drumul lung), minimum 10 minute. */
export function estimeaza(a: Punct, b: Punct): number {
  const km = distantaKm(a, b) * 1.3;
  return Math.max(10, Math.round((km / (km > 100 ? 90 : 60)) * 60));
}

export function durata(plan: PlanPreluare, a: string, b: string): number {
  const k = cheiePereche(a, b);
  return plan.corectii[k] ?? plan.durate[k] ?? 0;
}

/**
 * Ordinea opririlor cu cel mai scurt drum start → toate opririle → sfârșit.
 * Până la 8 opriri încearcă toate variantele; peste, cel mai apropiat vecin și apoi inversări de segmente.
 */
export function ordineOptima(chei: string[], cost: (a: string, b: string) => number, start = START, sfarsit = GRANITA): string[] {
  const total = (o: string[]) => [start, ...o, sfarsit].reduce((s, k, i, t) => (i ? s + cost(t[i - 1], k) : 0), 0);
  if (chei.length <= 8) {
    let best = chei;
    let bestCost = total(chei);
    const permuta = (prefix: string[], rest: string[]) => {
      if (!rest.length) {
        const c = total(prefix);
        if (c < bestCost) [best, bestCost] = [prefix, c];
        return;
      }
      rest.forEach((k, i) => permuta([...prefix, k], [...rest.slice(0, i), ...rest.slice(i + 1)]));
    };
    permuta([], chei);
    return best;
  }
  let ordine: string[] = [];
  const ramase = [...chei];
  while (ramase.length) {
    const de = ordine[ordine.length - 1] ?? start;
    ramase.sort((a, b) => cost(de, a) - cost(de, b));
    ordine.push(ramase.shift()!);
  }
  for (let imbunatatit = true; imbunatatit; ) {
    imbunatatit = false;
    for (let i = 0; i < ordine.length - 1; i++) {
      for (let j = i + 1; j < ordine.length; j++) {
        const alta = [...ordine.slice(0, i), ...ordine.slice(i, j + 1).reverse(), ...ordine.slice(j + 1)];
        if (total(alta) < total(ordine)) [ordine, imbunatatit] = [alta, true];
      }
    }
  }
  return ordine;
}

/**
 * Cele mai bune ordini ale opririlor, cu durata totală de condus (start → opriri → graniță) după duratele din plan.
 * Ordinea curentă e mereu în listă. Doar pentru cel mult `maxOpriri` opriri (se încearcă toate ordinile).
 */
export function ordiniAlternative(plan: PlanPreluare, cate = 5, maxOpriri = 7): { ordine: string[]; total: number }[] {
  const chei = plan.opriri.map((o) => o.cheie);
  if (chei.length < 2 || chei.length > maxOpriri) return [];
  const baza = plan.baza ?? plan.durate;
  const cost = (a: string, b: string) => plan.corectii[cheiePereche(a, b)] ?? baza[cheiePereche(a, b)] ?? 0;
  const total = (o: string[]) => [START, ...o, GRANITA].reduce((s, k, i, t) => (i ? s + cost(t[i - 1], k) : 0), 0);
  const toate: { ordine: string[]; total: number }[] = [];
  const permuta = (prefix: string[], rest: string[]) => {
    if (!rest.length) return void toate.push({ ordine: prefix, total: total(prefix) });
    rest.forEach((k, i) => permuta([...prefix, k], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  permuta([], chei);
  toate.sort((a, b) => a.total - b.total);
  const top = toate.slice(0, cate);
  if (!top.some((x) => x.ordine.join('|') === chei.join('|'))) top.push({ ordine: chei, total: total(chei) });
  return top;
}

export function inMinute(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Minute față de miezul nopții din ziua cursei → „HH:MM"; valorile negative sunt din ziua dinainte. */
export function oraDin(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const ora = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return min < 0 ? `${ora} (ziua dinainte)` : min >= 1440 ? `${ora} (ziua următoare)` : ora;
}

export interface Orar {
  /** Ora la care ajungi la fiecare punct de după graniță (adrese de destinație și aeroport), în ordinea în care le faci. Ora României. */
  dupa: { cheie: string; ora: number }[];
  plecare: number;
  /** Ora la care ajungi la fiecare client, în ordinea opririlor. */
  opriri: { cheie: string; ora: number }[];
  granita: number;
  iesire: number;
  /** Ora sosirii la aeroport, în ora României. */
  aeroport: number;
}

/** Calcul invers, de la ora la care vrei să ieși din țară. Toate orele sunt în minute. */
/** Punctele de după graniță, în ordinea făcută: adresele de destinație apoi aeroportul (sau invers, la alegere). */
export function lantDupaGranita(plan: Pick<PlanPreluare, 'destinatii' | 'adreseDupaAeroport'>): string[] {
  const adrese = (plan.destinatii ?? []).map((d) => d.cheie);
  return plan.adreseDupaAeroport ? [AEROPORT, ...adrese] : [...adrese, AEROPORT];
}

function dupaGranita(plan: PlanPreluare, iesire: number, minutePreluare: number): { dupa: Orar['dupa']; aeroport: number } {
  const dupa: Orar['dupa'] = [];
  let t = iesire;
  let de = GRANITA;
  for (const k of lantDupaGranita(plan)) {
    t += durata(plan, de, k);
    dupa.push({ cheie: k, ora: t });
    t += minutePreluare;
    de = k;
  }
  return { dupa, aeroport: dupa.find((x) => x.cheie === AEROPORT)!.ora };
}

export function calculeazaOrar(plan: PlanPreluare, iesire: number, minutePreluare: number, minuteGranita: number): Orar {
  const chei = plan.opriri.map((o) => o.cheie);
  const granita = iesire - minuteGranita;
  const opriri: Orar['opriri'] = [];
  let t = granita;
  for (let i = chei.length - 1; i >= 0; i--) {
    t -= durata(plan, chei[i], chei[i + 1] ?? GRANITA) + minutePreluare;
    opriri.unshift({ cheie: chei[i], ora: t });
  }
  const plecare = t - durata(plan, START, chei[0] ?? GRANITA);
  return { plecare, opriri, granita, iesire, ...dupaGranita(plan, iesire, minutePreluare) };
}

/** Calcul înainte, de la ora la care pleci de acasă: când ajungi la fiecare client, la graniță și la aeroport. Minute de la miezul nopții. */
export function calculeazaOrarInainte(plan: PlanPreluare, plecare: number, minutePreluare: number, minuteGranita: number): Orar {
  const chei = plan.opriri.map((o) => o.cheie);
  const opriri: Orar['opriri'] = [];
  let t = plecare;
  let de = START;
  for (const k of chei) {
    t += durata(plan, de, k);
    opriri.push({ cheie: k, ora: t });
    t += minutePreluare;
    de = k;
  }
  t += durata(plan, de, GRANITA);
  const granita = t;
  const iesire = granita + minuteGranita;
  return { plecare, opriri, granita, iesire, ...dupaGranita(plan, iesire, minutePreluare) };
}

/** Destinația finală a circuitului de preluare. */
export const DESTINATIE_FINALA = 'Budapest Liszt Ferenc International Airport';
/** Câte opriri intermediare acceptă Google Maps într-un link. */
export const MAX_OPRIRI_LINK = 9;

/** Punctul unei opriri pentru hărți: coordonatele când poziția e sigură, altfel adresa scrisă. */
function tintaOprire(o: OprirePlan): string {
  return o.punct && !o.aprox ? `${o.punct.lat},${o.punct.lon}` : interogare(o.adresa);
}

/**
 * Link de navigație pentru circuitul de preluare. Google Maps primește toate opririle, în ordine, până la aeroport.
 * Waze acceptă o singură destinație, deci duce la prima oprire rămasă (sau la aeroport, dacă nu mai e niciuna).
 * Pornește de la locul unde ești.
 */
export function linkCircuit(opriri: OprirePlan[], nav: 'google' | 'waze'): { href: string; taiate: number } {
  const q = encodeURIComponent;
  if (nav === 'waze') {
    const prima = opriri[0];
    const href = !prima
      ? `https://waze.com/ul?q=${q(DESTINATIE_FINALA)}&navigate=yes`
      : prima.punct && !prima.aprox
        ? `https://waze.com/ul?ll=${prima.punct.lat},${prima.punct.lon}&navigate=yes`
        : `https://waze.com/ul?q=${q(interogare(prima.adresa))}&navigate=yes`;
    return { href, taiate: Math.max(0, opriri.length - 1) };
  }
  const folosite = opriri.slice(0, MAX_OPRIRI_LINK);
  const puncte = folosite.map((o) => q(tintaOprire(o))).join('%7C');
  const href = `https://www.google.com/maps/dir/?api=1&destination=${q(DESTINATIE_FINALA)}${puncte ? `&waypoints=${puncte}` : ''}&travelmode=driving`;
  return { href, taiate: opriri.length - folosite.length };
}

/**
 * Adresele de lăsare de la dus care nu sunt aeroportul (hotel, adresă): oprirea se face după graniță, cu ora la care pasagerul vrea să ajungă.
 * La mai multe rezervări pe aceeași adresă se ia cea mai devreme oră.
 */
export function destinatiiDinRezervari(rezervari: Rezervare[]): OprirePlan[] {
  const adrese = new Map<string, OprirePlan>();
  for (const r of rezervari) {
    if (r.directie !== 'dus' || esteZbor(r)) continue;
    const parti = (r.lasare ?? '').split(/\s+\+\s+/).filter((p) => p.trim());
    for (const parte of parti) {
      const adresa = parte.replace(/\s*\([^()]*\)\s*$/, '').trim();
      const cheie = cheieAdresa(adresa);
      if (!cheie || /^aeroport/.test(cheie)) continue;
      const pasageri = parti.length === 1 ? r.pasageri : 1;
      const existenta = adrese.get(cheie);
      if (existenta) {
        existenta.pasageri += pasageri;
        if (r.nume && !existenta.nume.includes(r.nume)) existenta.nume.push(r.nume);
        if (r.ora && (!existenta.ora || r.ora < existenta.ora)) existenta.ora = r.ora;
      } else {
        adrese.set(cheie, { cheie, adresa, nume: r.nume ? [r.nume] : [], telefon: r.telefoane?.[0]?.numar, pasageri, ora: r.ora });
      }
    }
  }
  return [...adrese.values()];
}

/** Ora (HH:MM, ora Ungariei) la care vrei să ajungi la o adresă: cea scrisă în plan, altfel cea din rezervări. */
export const sosireAdresa = (plan: Pick<PlanPreluare, 'sosiri'>, d: Pick<OprirePlan, 'cheie' | 'ora'>): string | undefined => plan.sosiri?.[d.cheie] ?? d.ora;

/**
 * Adresele de destinație de acum (din rezervări), cu pozițiile găsite deja în plan și ordonate după ora de sosire dorită.
 * Cele fără oră merg la sfârșit, în ordinea rezervărilor.
 */
export function destinatiiActuale(plan: Pick<PlanPreluare, 'destinatii' | 'sosiri'>, rezervari: Rezervare[]): OprirePlan[] {
  return destinatiiDinRezervari(rezervari)
    .map((d) => {
      const veche = plan.destinatii?.find((x) => x.cheie === d.cheie);
      return veche ? { ...veche, nume: d.nume, telefon: d.telefon, pasageri: d.pasageri, ora: d.ora } : d;
    })
    .map((d, i) => ({ d, i, t: sosireAdresa(plan, d) }))
    .sort((a, b) => (a.t && b.t ? inMinute(a.t) - inMinute(b.t) : a.t ? -1 : b.t ? 1 : a.i - b.i))
    .map((x) => x.d);
}
