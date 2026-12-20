import { norm } from './preturi';

export interface Aeroport {
  iata: string;
  oras: string;
  tara: string;
  lat: number;
  lon: number;
  /** 0 mare, 1 mediu, 2 mic. */
  rang: number;
}

let incarcat: Promise<Aeroport[]> | undefined;

/** Lista (≈4000 de aeroporturi cu zboruri regulate) se încarcă la nevoie, ca să nu îngreuneze pornirea. */
export function aeroporturi(): Promise<Aeroport[]> {
  incarcat ??= import('./aeroporturi-date').then((m) => m.AEROPORTURI.map(([iata, oras, tara, lat, lon, rang]) => ({ iata, oras, tara, lat, lon, rang })));
  return incarcat;
}

/** Găsește aeroportul după cod IATA („STR”) sau după oraș („Cagliari”, „bristol”). La mai multe potriviri îl alege pe cel mai mare. */
export function gasesteAeroport(lista: Aeroport[], text: string | undefined): Aeroport | undefined {
  const t = norm(text ?? '');
  if (!t) return undefined;
  if (/^[a-z]{3}$/.test(t)) {
    const dupaCod = lista.find((a) => a.iata.toLowerCase() === t);
    if (dupaCod) return dupaCod;
  }
  const celMaiMare = (v: Aeroport[]) => v.sort((a, b) => a.rang - b.rang)[0];
  const exact = lista.filter((a) => norm(a.oras) === t);
  if (exact.length) return celMaiMare(exact);
  // „London Luton”, „Bristol airport”: orașul apare în text (cel puțin 4 litere, ca să nu potrivim „la”, „de” etc.).
  const continut = lista.filter((a) => {
    const o = norm(a.oras);
    return o.length >= 4 && (t.includes(o) || o.includes(t));
  });
  return continut.length ? celMaiMare(continut) : undefined;
}

/** Toate aeroporturile unui oraș („Londra” → LHR, LGW, STN, LTN…) sau, la cod IATA, doar acela. Lista e goală dacă nu recunoaște orașul. */
export function gasesteAeroporturi(lista: Aeroport[], text: string | undefined): Aeroport[] {
  const unul = gasesteAeroport(lista, text);
  if (!unul) return [];
  const t = norm(text ?? '');
  if (/^[a-z]{3}$/.test(t) && unul.iata.toLowerCase() === t) return [unul];
  const oras = norm(unul.oras);
  return lista.filter((a) => norm(a.oras) === oras && a.tara === unul.tara);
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
