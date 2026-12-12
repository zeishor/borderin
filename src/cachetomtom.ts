// Cache pentru răspunsurile TomTom: cota gratuită e mică (cereri pe lună), iar aceleași perechi de puncte se cer iar și iar la recalculări.
// Se ține în memorie și în localStorage (rezistă la închiderea aplicației). Se păstrează doar răspunsuri reușite.
import type { Punct } from './types';

const CHEIE = 'borderin-cache-tomtom';
const MAX = 3000;
export const ZILE = 24 * 3600_000;
const LIVE = 10 * 60_000;

let memorie: Map<string, [unknown, number]> | undefined;
let salvareProgramata = false;

function incarca(): Map<string, [unknown, number]> {
  if (memorie) return memorie;
  memorie = new Map();
  try {
    const brut = localStorage.getItem(CHEIE);
    if (brut) for (const [k, v] of Object.entries(JSON.parse(brut) as Record<string, [unknown, number]>)) memorie.set(k, v);
  } catch {
    /* fără localStorage sau date stricate: pornește gol */
  }
  return memorie;
}

function salveaza() {
  if (salvareProgramata) return;
  salvareProgramata = true;
  setTimeout(() => {
    salvareProgramata = false;
    const m = incarca();
    const acum = Date.now();
    for (const [k, [, exp]] of m) if (exp <= acum) m.delete(k);
    // Peste limită se șterg cele care expiră primele.
    const sortate = [...m.entries()].sort((a, b) => a[1][1] - b[1][1]);
    for (const [k] of sortate.slice(0, Math.max(0, sortate.length - MAX))) m.delete(k);
    try {
      localStorage.setItem(CHEIE, JSON.stringify(Object.fromEntries(m)));
    } catch {
      /* plin sau indisponibil: rămâne doar în memorie */
    }
  }, 500);
}

export function citeste<T>(cheie: string): T | undefined {
  const v = incarca().get(cheie);
  if (!v) return undefined;
  if (v[1] <= Date.now()) {
    memorie!.delete(cheie);
    return undefined;
  }
  return v[0] as T;
}

export function scrie(cheie: string, valoare: unknown, valabilMs: number) {
  incarca().set(cheie, [valoare, Date.now() + valabilMs]);
  salveaza();
}

export function uitaCacheTomtom() {
  memorie = new Map();
  try {
    localStorage.removeItem(CHEIE);
  } catch {
    /* nimic */
  }
}

const rotunjit = (p: Punct) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;

/**
 * Cheia unei perechi de puncte la o oră: ora se rotunjește la 15 minute (traficul prezis nu se schimbă mai fin),
 * traficul live ține 10 minute, „oricând" (media zilei) nu depinde de oră.
 */
export function cheiePerechea(a: Punct, b: Punct, cand?: { dateTime: string } | 'acum', prefix = 'd'): { cheie: string; valabilMs: number } {
  let mod = 'any';
  let valabilMs = 7 * ZILE;
  if (cand === 'acum') {
    mod = `live${Math.floor(Date.now() / LIVE)}`;
    valabilMs = LIVE;
  } else if (cand) {
    const m = /^(.*T\d\d):(\d\d)/.exec(cand.dateTime);
    mod = m ? `${m[1]}:${String(Math.floor(Number(m[2]) / 15) * 15).padStart(2, '0')}` : cand.dateTime;
  }
  return { cheie: `${prefix}|${mod}|${rotunjit(a)}|${rotunjit(b)}`, valabilMs };
}

/** Matricea din cache dacă toate perechile sunt acolo; altfel se cere și se păstrează fiecare pereche. */
export async function matriceCuCache(
  puncte: Punct[],
  cand: { dateTime: string } | 'acum' | undefined,
  prefix: string,
  cere: () => Promise<(number | null)[][]>,
): Promise<(number | null)[][]> {
  const dinCache = puncte.map((a) => puncte.map((b) => citeste<number | null>(cheiePerechea(a, b, cand, prefix).cheie)));
  if (dinCache.every((rand, i) => rand.every((v, j) => i === j || v !== undefined))) return dinCache.map((rand, i) => rand.map((v, j) => (i === j ? null : (v ?? null))));
  const rezultat = await cere();
  puncte.forEach((a, i) =>
    puncte.forEach((b, j) => {
      if (i === j) return;
      const { cheie, valabilMs } = cheiePerechea(a, b, cand, prefix);
      scrie(cheie, rezultat[i][j], valabilMs);
    }),
  );
  return rezultat;
}
