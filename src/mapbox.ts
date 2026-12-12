// Mapbox: durate între puncte (Matrix API, fără trafic, stabile) și pe porțiuni cu trafic la o oră anume (Directions API, driving-traffic).
// Nu caută adrese: geocodarea Mapbox nu permite păstrarea rezultatelor. Se trimit doar coordonate.
import { citeste, scrie, cheiePerechea, matriceCuCache } from './cachetomtom';
import { EroareRuta } from './eroareruta';
import type { Punct } from './types';

const BAZA = 'https://api.mapbox.com';
const PREFIX = 'mb';

async function cere(url: string): Promise<any> {
  let r: Response;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new EroareRuta('Nu am putut contacta Mapbox (fără internet?).', 'retea');
  }
  if (r.status === 401 || r.status === 403) throw new EroareRuta('Cheia Mapbox nu e acceptată. Verific-o în Setări.', 'cheie');
  if (r.status === 429) throw new EroareRuta('Mapbox: prea multe cereri într-un minut.', 'pauza');
  if (!r.ok) throw new EroareRuta(`Mapbox a răspuns cu eroarea ${r.status}.`, 'alta');
  return r.json();
}

const coord = (p: Punct) => `${p.lon},${p.lat}`;

/** Minutele de condus între toate perechile (profil `driving`, fără trafic live: același rezultat la fiecare calcul); `null` unde nu există drum. Până la 25 de puncte. */
export function matrice(puncte: Punct[], token: string): Promise<(number | null)[][]> {
  if (puncte.length > 25) throw new EroareRuta('Prea multe puncte pentru Mapbox (maximum 25).', 'alta');
  return matriceCuCache(puncte, undefined, PREFIX, async () => {
    const j = await cere(`${BAZA}/directions-matrix/v1/mapbox/driving/${puncte.map(coord).join(';')}?annotations=duration&access_token=${encodeURIComponent(token)}`);
    if (!Array.isArray(j.durations)) throw new EroareRuta('Mapbox nu a întors durate.', 'alta');
    return j.durations.map((rand: (number | null)[]) => rand.map((s) => (s === null ? null : Math.round(s / 60))));
  });
}

/** Durata între două puncte cu trafic prezis pentru ora dată (`dateTime` locală, în viitor) sau live ("acum"). `null` dacă nu există drum. */
export async function durataLa(a: Punct, b: Punct, cand: { dateTime: string } | 'acum', token: string): Promise<number | null> {
  const { cheie, valabilMs } = cheiePerechea(a, b, cand, PREFIX);
  const memorat = citeste<number | null>(cheie);
  if (memorat !== undefined) return memorat;
  const ora = cand === 'acum' ? '' : `&depart_at=${encodeURIComponent(cand.dateTime.slice(0, 16))}`;
  const j = await cere(`${BAZA}/directions/v5/mapbox/driving-traffic/${coord(a)};${coord(b)}?overview=false${ora}&access_token=${encodeURIComponent(token)}`);
  const s = j.routes?.[0]?.duration;
  const min = typeof s === 'number' ? Math.round(s / 60) : null;
  scrie(cheie, min, valabilMs);
  return min;
}

/** Matricea la o oră anume, din cereri Directions pe fiecare pereche (maximum 12 puncte; câte 4 odată, sub limita pe minut). */
export async function matriceLa(puncte: Punct[], cand: { dateTime: string } | 'acum', token: string): Promise<(number | null)[][]> {
  const n = puncte.length;
  if (n > 12) throw new EroareRuta('Prea multe puncte pentru calcul pe porțiuni la Mapbox.', 'alta');
  const rezultat: (number | null)[][] = puncte.map(() => Array(n).fill(null));
  const perechi: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) perechi.push([i, j]);
  for (let k = 0; k < perechi.length; k += 4) {
    await Promise.all(
      perechi.slice(k, k + 4).map(async ([i, j]) => {
        rezultat[i][j] = await durataLa(puncte[i], puncte[j], cand, token);
      }),
    );
  }
  return rezultat;
}
