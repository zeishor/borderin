// Cât din cota gratuită lunară s-a folosit din aplicație (estimare locală) și ce servicii sunt oprite temporar.
// Cota reală e în contul fiecărui serviciu; aici se numără doar cererile făcute de aplicație, ca să nu se ajungă la limită.
export type Furnizor = 'tomtom' | 'mapbox' | 'ors';

export const ETICHETE: Record<Furnizor, string> = { tomtom: 'TomTom', mapbox: 'Mapbox', ors: 'openrouteservice' };

/** Cota lunară gratuită și plafonul la care aplicația se oprește singură (o rezervă sub limita reală). ORS nu are plafon propriu: limita lui e pe zi. */
export const PLAFON: Partial<Record<Furnizor, { cota: number; plafon: number }>> = {
  tomtom: { cota: 2500, plafon: 2400 },
  mapbox: { cota: 100_000, plafon: 90_000 },
};

const CHEIE = 'borderin-kvota';

interface Stare {
  luna: string;
  folosit: Partial<Record<Furnizor, number>>;
  pana: Partial<Record<Furnizor, number>>;
}

const lunaDin = (ms: number) => new Date(ms).toISOString().slice(0, 7);
export const inceputLunaUrmatoare = (ms: number) => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
};

/** Starea și în memorie, ca să funcționeze și fără localStorage. */
let memorata: Stare | undefined;

function citeste(acum: number): Stare {
  let s: Stare | undefined = memorata;
  try {
    s = JSON.parse(localStorage.getItem(CHEIE) ?? 'null') ?? s;
  } catch {
    /* rămâne cea din memorie */
  }
  // Luna nouă: contoarele pornesc de la zero.
  if (!s || s.luna !== lunaDin(acum)) return { luna: lunaDin(acum), folosit: {}, pana: s?.pana ?? {} };
  return s;
}

function scrie(s: Stare) {
  memorata = s;
  try {
    localStorage.setItem(CHEIE, JSON.stringify(s));
  } catch {
    /* fără localStorage */
  }
}

/** Poate fi folosit acum, pentru o cerere de `cost` unități (opritul temporar și plafonul lunar se verifică). */
export function disponibil(f: Furnizor, cost = 1, acum = Date.now()): boolean {
  const s = citeste(acum);
  if ((s.pana[f] ?? 0) > acum) return false;
  const p = PLAFON[f];
  return !p || (s.folosit[f] ?? 0) + cost <= p.plafon;
}

export function inregistreaza(f: Furnizor, cost: number, acum = Date.now()) {
  const s = citeste(acum);
  s.folosit[f] = (s.folosit[f] ?? 0) + cost;
  scrie(s);
}

/** Oprește serviciul până la un moment (ms). */
export function blocheaza(f: Furnizor, panaLa: number, acum = Date.now()) {
  const s = citeste(acum);
  s.pana[f] = panaLa;
  scrie(s);
}

export function deblocheaza(f: Furnizor) {
  const s = citeste(Date.now());
  delete s.pana[f];
  scrie(s);
}

export interface Rezumat {
  furnizor: Furnizor;
  folosit: number;
  cota?: number;
  /** Oprit până la acest moment (ms), dacă e oprit. */
  blocatPana?: number;
}

export function rezumat(acum = Date.now()): Rezumat[] {
  const s = citeste(acum);
  return (['tomtom', 'mapbox', 'ors'] as Furnizor[]).map((f) => ({
    furnizor: f,
    folosit: s.folosit[f] ?? 0,
    cota: PLAFON[f]?.cota,
    blocatPana: (s.pana[f] ?? 0) > acum ? s.pana[f] : undefined,
  }));
}

export function uitaKvota() {
  memorata = undefined;
  try {
    localStorage.removeItem(CHEIE);
  } catch {
    /* nimic */
  }
}
