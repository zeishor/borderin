// Prognoza meteo (Open-Meteo, gratuit, fără cheie) și cât încetinește vremea drumul. Se trimit doar coordonate și date.
import type { Punct } from './types';

export interface Conditii {
  /** °C */
  temp: number;
  /** % */
  umiditate: number;
  /** mm în ultima oră */
  precip: number;
  /** cm în ultima oră */
  zapada: number;
  /** cod WMO */
  cod: number;
  /** metri */
  vizibilitate: number;
  /** km/h */
  rafale: number;
}

export interface Efect {
  /** Cât se adaugă la durată: 0.25 = +25%. */
  factor: number;
  /** Ce condiții încetinesc drumul, pentru afișare. */
  motiv: string;
}

const CEATA = [45, 48];
const BURNITA_PLOAIE = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82];
const INGHETAT = [56, 57, 66, 67];
const ZAPADA = [71, 73, 75, 77, 85, 86];
const FACTOR_MAXIM = 0.5;

/**
 * Cât încetinește vremea drumul. Reguli prudente, nu măsurători: la frig cu burniță, ceață sau umezeală se presupune polei;
 * se ia cel mai rău efect, nu suma lor. `prudenta` îl scalează (1 = normal).
 */
export function evalueaza(c: Conditii, prudenta = 1): Efect {
  const efecte: { factor: number; motiv: string }[] = [];
  // Polei: frig cu precipitații, burniță sau ceață = probabil; doar frig și umezeală mare = posibil.
  const precipita = c.precip > 0.05 || BURNITA_PLOAIE.includes(c.cod) || CEATA.includes(c.cod);
  if (INGHETAT.includes(c.cod)) efecte.push({ factor: 0.4, motiv: 'ploaie sau burniță înghețată (polei)' });
  else if (c.temp <= 1.5 && precipita) efecte.push({ factor: 0.3, motiv: 'polei probabil' });
  else if (c.temp <= 0.5 && c.umiditate >= 92) efecte.push({ factor: 0.15, motiv: 'polei posibil (frig și umezeală)' });
  if (CEATA.includes(c.cod) || c.vizibilitate < 1000) {
    const f = c.vizibilitate < 200 ? 0.35 : c.vizibilitate < 500 ? 0.25 : 0.15;
    efecte.push({ factor: f, motiv: `ceață (vizibilitate ${Math.round(c.vizibilitate)} m)` });
  }
  if (c.zapada >= 2) efecte.push({ factor: 0.35, motiv: 'ninsoare puternică' });
  else if (c.zapada >= 0.5 || c.cod === 75 || c.cod === 86) efecte.push({ factor: 0.2, motiv: 'ninsoare' });
  else if (c.zapada > 0 || ZAPADA.includes(c.cod)) efecte.push({ factor: 0.1, motiv: 'ninsoare slabă' });
  if (c.precip >= 5) efecte.push({ factor: 0.12, motiv: 'ploaie puternică' });
  else if (c.precip >= 2) efecte.push({ factor: 0.06, motiv: 'ploaie' });
  if (c.cod >= 95) efecte.push({ factor: 0.15, motiv: 'furtună' });
  if (c.rafale >= 80) efecte.push({ factor: 0.12, motiv: 'vânt foarte puternic' });
  else if (c.rafale >= 60) efecte.push({ factor: 0.06, motiv: 'vânt puternic' });

  if (!efecte.length) return { factor: 0, motiv: '' };
  const cel = efecte.reduce((a, b) => (b.factor > a.factor ? b : a));
  const factor = Math.round(Math.min(FACTOR_MAXIM, cel.factor * prudenta) * 100) / 100;
  const altele = efecte.filter((e) => e !== cel).map((e) => e.motiv);
  return { factor, motiv: [`${cel.motiv}, ${Math.round(c.temp)}°C`, ...altele].join(', ') };
}

/** Prognoza pe ore pentru un loc: cheia e „YYYY-MM-DDTHH" (ora locală a României). */
export type Prognoza = Map<string, Conditii>;

const MEMORIE = new Map<string, { la: number; cerere: Promise<Prognoza | undefined> }>();
const VALABIL_MS = 30 * 60_000;

/** Uită prognozele păstrate (la teste). */
export function uitaPrognozele(): void {
  MEMORIE.clear();
}

const VARIABILE = 'temperature_2m,relative_humidity_2m,precipitation,snowfall,weather_code,visibility,wind_gusts_10m';

/** Prognoza pe ore între două zile (YYYY-MM-DD); `undefined` dacă serviciul nu răspunde sau data e prea departe. */
export function prognoza(p: Punct, dela: string, panala: string): Promise<Prognoza | undefined> {
  const cheie = `${p.lat.toFixed(1)},${p.lon.toFixed(1)}|${dela}|${panala}`;
  const memorata = MEMORIE.get(cheie);
  // O prognoză mai veche de o jumătate de oră se cere din nou: recalcularea trebuie să vadă ultima prognoză.
  let cerere = memorata && Date.now() - memorata.la < VALABIL_MS ? memorata.cerere : undefined;
  if (!cerere) {
    cerere = (async () => {
      try {
        const q = new URLSearchParams({
          latitude: p.lat.toFixed(3),
          longitude: p.lon.toFixed(3),
          hourly: VARIABILE,
          timezone: 'Europe/Bucharest',
          start_date: dela,
          end_date: panala,
        });
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) return undefined;
        const j = await r.json();
        const h = j.hourly;
        if (!h?.time) return undefined;
        const harta: Prognoza = new Map();
        (h.time as string[]).forEach((t, i) =>
          harta.set(t.slice(0, 13), {
            temp: h.temperature_2m[i] ?? 10,
            umiditate: h.relative_humidity_2m[i] ?? 0,
            precip: h.precipitation[i] ?? 0,
            zapada: h.snowfall[i] ?? 0,
            cod: h.weather_code[i] ?? 0,
            vizibilitate: h.visibility[i] ?? 20000,
            rafale: h.wind_gusts_10m[i] ?? 0,
          }),
        );
        return harta;
      } catch {
        return undefined;
      }
    })();
    MEMORIE.set(cheie, { la: Date.now(), cerere });
  }
  return cerere;
}

/** Condițiile la un moment dat (ms, ora dispozitivului = ora României), din prognoza unui loc. */
export function conditiiLa(p: Prognoza | undefined, momentMs: number): Conditii | undefined {
  if (!p) return undefined;
  const d = new Date(momentMs);
  const z = (n: number) => String(n).padStart(2, '0');
  return p.get(`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}`);
}

/** „YYYY-MM-DD" pentru un moment. */
export function ziua(momentMs: number): string {
  const d = new Date(momentMs);
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
