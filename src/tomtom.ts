// TomTom: căutarea adreselor și duratele dintre ele, cu trafic istoric. Se trimit doar adrese și coordonate, fără nume sau telefoane.
import { cuvantStrada, type Gasit } from './ors';
import { norm } from './preturi';
import type { Punct } from './types';

const BAZA = 'https://api.tomtom.com';

async function cere(url: string, corp?: unknown): Promise<any> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: corp ? 'POST' : 'GET',
      headers: corp ? { 'Content-Type': 'application/json' } : undefined,
      body: corp ? JSON.stringify(corp) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error('Nu am putut contacta TomTom (fără internet?).');
  }
  if (r.status === 401 || r.status === 403) throw new Error('Cheia TomTom nu e acceptată (sau nu are acces la acest serviciu). Verific-o în Setări.');
  if (r.status === 429) throw new Error('Limita gratuită TomTom a fost atinsă. Încearcă mai târziu.');
  if (!r.ok) throw new Error(`TomTom a răspuns cu eroarea ${r.status}.`);
  return r.json();
}

/** Alege din rezultatele TomTom: întâi strada cerută (cu număr dacă se poate), apoi orice din localitate. */
export function alegeRezultat(rezultate: any[], localitate: string, strada: string): Gasit | undefined {
  const loc = norm(localitate);
  const cuvant = cuvantStrada(strada);
  const contine = (campuri: unknown[], ce: string) => campuri.some((x) => typeof x === 'string' && norm(x).includes(ce));
  const lista = rezultate
    .filter((f) => f.position)
    .map((f) => {
      const a = f.address ?? {};
      // Doar localitatea rezultatului contează: „Strada Bucovăț, București" nu e în Bucovăț.
      const inLocalitate = contine([a.municipality, a.localName, a.municipalitySubdivision, f.type === 'Geography' ? a.freeformAddress : undefined], loc);
      const eStrada = ['Point Address', 'Address Range', 'Street', 'Cross Street'].includes(f.type);
      return {
        lat: f.position.lat as number,
        lon: f.position.lon as number,
        eticheta: String(a.freeformAddress ?? ''),
        inLocalitate,
        cuNumar: f.type === 'Point Address',
        precis: inLocalitate && eStrada && !!cuvant && contine([a.streetName, a.freeformAddress], cuvant),
      };
    });
  // Un rezultat din altă localitate e mai rău decât niciunul.
  const bun = lista.find((x) => x.precis && x.cuNumar) ?? lista.find((x) => x.precis) ?? lista.find((x) => x.inLocalitate);
  return bun && { lat: bun.lat, lon: bun.lon, precis: bun.precis, eticheta: bun.eticheta };
}

/** Caută o adresă în România, încercând variantele pe rând până găsește strada. */
export async function cautaAdresa(variante: string[], localitate: string, strada: string, cheie: string): Promise<Gasit | undefined> {
  let rezerva: Gasit | undefined;
  for (const text of variante) {
    const p = new URLSearchParams({ key: cheie, countrySet: 'RO', lat: '45.75', lon: '21.23', limit: '10' });
    const j = await cere(`${BAZA}/search/2/geocode/${encodeURIComponent(text)}.json?${p}`);
    const gasit = alegeRezultat(j.results ?? [], localitate, strada);
    if (gasit?.precis) return gasit;
    rezerva ??= gasit;
  }
  return rezerva;
}

/** Cât de multe celule acceptă o cerere (traffic istoric, fastest, car, fără alte opțiuni: fără limită de zonă). */
const CELULE = 200;

/** Minutele de condus între toate perechile de puncte, cu trafic istoric; `null` unde serviciul nu găsește drum. */
export async function matrice(puncte: Punct[], cheie: string, cand?: { dateTime: string } | 'acum'): Promise<(number | null)[][]> {
  const n = puncte.length;
  // Cu oră anume sau trafic live, o cerere acceptă doar 100 de celule.
  const celule = cand ? 100 : CELULE;
  const options =
    cand === 'acum'
      ? { departAt: 'now', routeType: 'fastest', traffic: 'live', travelMode: 'car' }
      : cand
        ? { departAt: cand.dateTime, routeType: 'fastest', traffic: 'historical', travelMode: 'car' }
        : { departAt: 'any', routeType: 'fastest', traffic: 'historical', travelMode: 'car' };
  const punct = (p: Punct) => ({ point: { latitude: p.lat, longitude: p.lon } });
  const rezultat: (number | null)[][] = [];
  // Matricele mari se cer pe bucăți de randuri, ca să nu depășească limita unei cereri.
  const randuri = Math.max(1, Math.floor(celule / n));
  for (let de = 0; de < n; de += randuri) {
    const origini = puncte.slice(de, de + randuri);
    const j = await cere(`${BAZA}/routing/matrix/2?key=${encodeURIComponent(cheie)}`, {
      origins: origini.map(punct),
      destinations: puncte.map(punct),
      options,
    });
    const bucata: (number | null)[][] = origini.map(() => Array(n).fill(null));
    for (const c of j.data ?? []) {
      const s = c.routeSummary?.travelTimeInSeconds;
      if (typeof s === 'number') bucata[c.originIndex][c.destinationIndex] = Math.round(s / 60);
    }
    rezultat.push(...bucata);
  }
  return rezultat;
}

/**
 * Durata în minute dintre două puncte, la o oră anume: trafic prezis din tiparele istorice (`dateTime` locală la origine, în viitor),
 * sau trafic live dacă ora a trecut ("acum"). `null` dacă serviciul nu găsește drum.
 */
export async function durataLa(a: Punct, b: Punct, cand: { dateTime: string } | 'acum', cheie: string): Promise<number | null> {
  const punct = (p: Punct) => ({ point: { latitude: p.lat, longitude: p.lon } });
  const j = await cere(`${BAZA}/routing/matrix/2?key=${encodeURIComponent(cheie)}`, {
    origins: [punct(a)],
    destinations: [punct(b)],
    options:
      cand === 'acum'
        ? { departAt: 'now', routeType: 'fastest', traffic: 'live', travelMode: 'car' }
        : { departAt: cand.dateTime, routeType: 'fastest', traffic: 'historical', travelMode: 'car' },
  });
  const s = j.data?.[0]?.routeSummary?.travelTimeInSeconds;
  return typeof s === 'number' ? Math.round(s / 60) : null;
}
