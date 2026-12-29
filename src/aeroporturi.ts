import { norm } from './preturi';

export interface Aeroport {
  iata: string;
  oras: string;
  tara: string;
  lat: number;
  lon: number;
  /** 0 mare, 1 mediu, 2 mic. */
  rang: number;
  /** Nume sub care e cunoscut (orașul, numele aeroportului, cuvinte cheie), normalizate. */
  etichete: string[];
}

let incarcat: Promise<Aeroport[]> | undefined;

/** Lista (≈4000 de aeroporturi cu zboruri regulate) se încarcă la nevoie, ca să nu îngreuneze pornirea. */
export function aeroporturi(): Promise<Aeroport[]> {
  incarcat ??= import('./aeroporturi-date').then((m) =>
    m.AEROPORTURI.map(([iata, oras, tara, lat, lon, rang, etichete]) => ({ iata, oras, tara, lat, lon, rang, etichete: etichete.split('|').filter(Boolean) })),
  );
  return incarcat;
}

/** Cum scriu dispecerii orașele (în română) față de numele din listă (în engleză sau în limba locală). */
const NUME_ALTERNATIVE: Record<string, string> = {
  roma: 'rome',
  londra: 'london',
  viena: 'vienna',
  venetia: 'venice',
  milano: 'milan',
  torino: 'turin',
  napoli: 'naples',
  neapole: 'naples',
  florenta: 'florence',
  genova: 'genoa',
  praga: 'prague',
  varsovia: 'warsaw',
  cracovia: 'krakow',
  bruxelles: 'brussels',
  atena: 'athens',
  lisabona: 'lisbon',
  copenhaga: 'copenhagen',
  munchen: 'munich',
  koln: 'cologne',
  nurnberg: 'nuremberg',
  hanovra: 'hannover',
  marsilia: 'marseille',
  bucuresti: 'bucharest',
  belgrad: 'belgrade',
  salonic: 'thessaloniki',
  moscova: 'moscow',
  kiev: 'kyiv',
  ierusalim: 'jerusalem',
};

const cuvinte = (t: string) => ` ${t} `;

/**
 * Aeroporturile unui oraș sau ale unui nume („Londra”, „Frankfurt”, „Milano Bergamo”, „STR”). Un cod IATA dă doar aeroportul lui.
 * Se potrivește după orașul oficial, numele aeroportului și numele alternative, pe cuvinte întregi. Dacă numele există în mai multe țări
 * (Roma din Australia, Naples din SUA), rămân doar aeroporturile din țara celui mai mare aeroport găsit. Cele mai mari vin primele.
 */
export function gasesteAeroporturi(lista: Aeroport[], text: string | undefined): Aeroport[] {
  const intreg = gasesteExact(lista, text);
  if (intreg.length) return intreg;
  // „Ryanair, Atena”, „Atena (Wizz)”: compania sau alte cuvinte pe lângă oraș. Încercăm bucată cu bucată, de la ultima spre prima.
  const bucati = (text ?? '').split(/[,;/()\-–]+/).map((x) => x.trim()).filter(Boolean);
  if (bucati.length > 1) {
    for (const b of bucati.reverse()) {
      const g = gasesteExact(lista, b);
      if (g.length) return g;
    }
  }
  const cuvinteText = (text ?? '').split(/\s+/).filter((x) => norm(x).length >= 3);
  if (cuvinteText.length > 1) {
    for (const c of cuvinteText.reverse()) {
      const g = gasesteExact(lista, c);
      if (g.length) return g;
    }
  }
  return [];
}

function gasesteExact(lista: Aeroport[], text: string | undefined): Aeroport[] {
  const t = norm(text ?? '');
  if (!t) return [];
  if (/^[a-z]{3}$/.test(t)) {
    const dupaCod = lista.find((a) => a.iata.toLowerCase() === t);
    if (dupaCod) return [dupaCod];
  }
  // Numele scris și forma alternativă („milano” și „milan”): unele aeroporturi poartă una, altele pe cealaltă.
  const termeni = [t, NUME_ALTERNATIVE[t]].filter((x): x is string => Boolean(x));
  const potrivit = (a: Aeroport) =>
    a.etichete.some((e) => termeni.some((x) => e === x || (e.length >= 4 && (cuvinte(x).includes(cuvinte(e)) || cuvinte(e).includes(cuvinte(x))))));
  const gasite = lista.filter(potrivit);
  if (!gasite.length) return [];
  const exacte = gasite.filter((a) => a.etichete.some((e) => termeni.includes(e)));
  const baza = [...(exacte.length ? exacte : gasite)].sort((a, b) => a.rang - b.rang)[0];
  return gasite.filter((a) => a.tara === baza.tara).sort((a, b) => a.rang - b.rang);
}

/** Cel mai mare aeroport care se potrivește (pentru durata zborului). */
export function gasesteAeroport(lista: Aeroport[], text: string | undefined): Aeroport | undefined {
  return gasesteAeroporturi(lista, text)[0];
}

export function distantaKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Durata zborului în minute: ~750 km/h de croazieră plus 30 de minute de rulare, urcare și coborâre; rotunjită la 15 minute. */
export function durataZborMin(km: number): number {
  return Math.ceil(((km / 750) * 60 + 30) / 15) * 15;
}

export const DURATA_IMPLICITA_MIN = 150;

/**
 * Când merită întrebat API-ul despre estimare: la jumătatea zborului, dar nu mai devreme de 90 și nu mai târziu de 25 de minute
 * înainte de aterizare. Până atunci avionul e de obicei decolat, iar o estimare apare abia după decolare.
 */
export function momentVerificare(aterizareMs: number, durataMin: number): number {
  const inainte = Math.min(90, Math.max(25, durataMin / 2));
  return aterizareMs - inainte * 60_000;
}
