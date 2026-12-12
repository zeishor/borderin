// TomTom: căutarea adreselor și duratele dintre ele, cu trafic istoric. Se trimit doar adrese și coordonate, fără nume sau telefoane.
import { cuvantStrada, seRecunoaste, type Gasit } from './ors';
import { norm } from './preturi';
import { EroareRuta } from './eroareruta';
import { cheiePerechea, citeste, scrie, ZILE } from './cachetomtom';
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
    throw new EroareRuta('Nu am putut contacta TomTom (fără internet?).', 'retea');
  }
  if (r.status === 401 || r.status === 403) {
    let text = '';
    try {
      text = await r.text();
    } catch {
      /* fără corp */
    }
    // 403 poate însemna și cota lunară epuizată (OVER_TRANSACTION_LIMIT), nu doar cheie greșită.
    if (/OVER_TRANSACTION_LIMIT|quota|limit/i.test(text)) throw new EroareRuta('Cota gratuită TomTom (lunară) a fost atinsă.', 'cota');
    throw new EroareRuta('Cheia TomTom nu e acceptată (sau nu are acces la acest serviciu). Verific-o în Setări.', 'cheie');
  }
  if (r.status === 429) throw new EroareRuta('TomTom a refuzat cererea (prea multe cereri sau cota atinsă).', 'pauza');
  if (!r.ok) throw new EroareRuta(`TomTom a răspuns cu eroarea ${r.status}.`, 'alta');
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
        precis: inLocalitate && eStrada && !!cuvant && seRecunoaste([a.streetName, a.freeformAddress], cuvant),
      };
    });
  // Un rezultat din altă localitate e mai rău decât niciunul.
  const bun = lista.find((x) => x.precis && x.cuNumar) ?? lista.find((x) => x.precis) ?? lista.find((x) => x.inLocalitate);
  return bun && { lat: bun.lat, lon: bun.lon, precis: bun.precis, eticheta: bun.eticheta };
}

/**
 * Alege un loc (benzinărie, magazin, stație) din rezultatele căutării libere: doar din localitatea cerută. E „precis" numai dacă
 * numele sau adresa lui conțin toate cuvintele căutate („Petrom" și „Podgoria"); altfel, dacă sunt mai multe, nu se alege la întâmplare.
 */
export function alegeLoc(rezultate: any[], localitate: string, cuvinte: string[]): Gasit | undefined {
  const loc = norm(localitate);
  const lista = rezultate
    .filter((f) => f.position && f.type === 'POI')
    .map((f) => {
      const a = f.address ?? {};
      const text = norm([f.poi?.name, ...(f.poi?.brands ?? []).map((b: any) => b.name), a.freeformAddress, a.municipalitySubdivision, a.localName].filter((x) => typeof x === 'string').join(' '));
      const inLocalitate = [a.municipality, a.localName, a.freeformAddress].some((x) => typeof x === 'string' && norm(x).includes(loc));
      return { f, inLocalitate, potrivite: cuvinte.filter((c) => text.includes(c)).length };
    })
    .filter((x) => x.inLocalitate && x.potrivite > 0)
    .sort((x, y) => y.potrivite - x.potrivite);
  const cel = lista[0];
  if (!cel) return undefined;
  const precis = cel.potrivite === cuvinte.length && lista.filter((x) => x.potrivite === cel.potrivite).length === 1;
  return { lat: cel.f.position.lat, lon: cel.f.position.lon, precis, eticheta: `${cel.f.poi?.name ?? ''}, ${cel.f.address?.freeformAddress ?? ''}`.replace(/^, /, '') };
}

/** Caută o adresă în România, încercând variantele pe rând până găsește strada. */
export async function cautaAdresa(variante: string[], localitate: string, strada: string, cheie: string): Promise<Gasit | undefined> {
  const cheieCache = `g|${JSON.stringify([variante, localitate, strada])}`;
  const memorat = citeste<Gasit>(cheieCache);
  if (memorat) return memorat;
  let rezerva: Gasit | undefined;
  for (const text of variante) {
    const p = new URLSearchParams({ key: cheie, countrySet: 'RO', lat: '45.75', lon: '21.23', limit: '10' });
    const j = await cere(`${BAZA}/search/2/geocode/${encodeURIComponent(text)}.json?${p}`);
    const gasit = alegeRezultat(j.results ?? [], localitate, strada);
    if (gasit?.precis) {
      scrie(cheieCache, gasit, 30 * ZILE);
      return gasit;
    }
    rezerva ??= gasit;
  }
  // Niciun rezultat precis: poate nu e o stradă, ci un loc („Podgoria Petrom, Arad"): căutare liberă, cu locurile de interes.
  const cuvinte = norm(strada).replace(/^(strada|bulevardul|calea|aleea|piata|splaiul|intrarea|soseaua)\s+/, '').split(/[^a-z0-9]+/).filter((c) => c.length >= 3);
  if (!rezerva?.precis && cuvinte.length) {
    const p = new URLSearchParams({ key: cheie, countrySet: 'RO', lat: '45.75', lon: '21.23', limit: '15', typeahead: 'false' });
    const j = await cere(`${BAZA}/search/2/search/${encodeURIComponent(`${cuvinte.join(' ')} ${localitate}`)}.json?${p}`);
    const loc = alegeLoc(j.results ?? [], localitate, cuvinte);
    if (loc) rezerva = loc.precis || !rezerva ? loc : rezerva;
  }
  if (rezerva) scrie(cheieCache, rezerva, rezerva.precis ? 30 * ZILE : 7 * ZILE);
  return rezerva;
}

/** Cât de multe celule acceptă o cerere (traffic istoric, fastest, car, fără alte opțiuni: fără limită de zonă). */
const CELULE = 200;

/** Minutele de condus între toate perechile de puncte, cu trafic istoric; `null` unde serviciul nu găsește drum. */
export async function matrice(puncte: Punct[], cheie: string, cand?: { dateTime: string } | 'acum'): Promise<(number | null)[][]> {
  const n = puncte.length;
  // Dacă toate perechile sunt deja în cache (recalculări, aceleași opriri), nu se mai cere nimic.
  const dinCache = puncte.map((a) => puncte.map((b) => citeste<number | null>(cheiePerechea(a, b, cand).cheie)));
  if (dinCache.every((rand, i) => rand.every((v, j) => i === j || v !== undefined))) return dinCache.map((rand, i) => rand.map((v, j) => (i === j ? null : (v ?? null))));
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
  puncte.forEach((a, i) =>
    puncte.forEach((b, j) => {
      if (i === j) return;
      const { cheie, valabilMs } = cheiePerechea(a, b, cand);
      scrie(cheie, rezultat[i][j], valabilMs);
    }),
  );
  return rezultat;
}

/**
 * Durata în minute dintre două puncte, la o oră anume: trafic prezis din tiparele istorice (`dateTime` locală la origine, în viitor),
 * sau trafic live dacă ora a trecut ("acum"). `null` dacă serviciul nu găsește drum.
 */
export async function durataLa(a: Punct, b: Punct, cand: { dateTime: string } | 'acum', cheie: string): Promise<number | null> {
  const { cheie: cheieCache, valabilMs } = cheiePerechea(a, b, cand);
  const memorat = citeste<number | null>(cheieCache);
  if (memorat !== undefined) return memorat;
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
  const min = typeof s === 'number' ? Math.round(s / 60) : null;
  scrie(cheieCache, min, valabilMs);
  return min;
}
