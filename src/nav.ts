import { coordonateDin } from './ruta';

export type Navigatie = 'google' | 'waze';

export const NAVIGATII: { id: Navigatie; nume: string }[] = [
  { id: 'google', nume: 'Google Maps' },
  { id: 'waze', nume: 'Waze' },
];

const CHEIE = 'borderin.navigatie';

export function navigatieAleasa(): Navigatie {
  try {
    const v = localStorage.getItem(CHEIE);
    if (NAVIGATII.some((n) => n.id === v)) return v as Navigatie;
  } catch {
    /* implicit */
  }
  return 'google';
}

export function salveazaNavigatie(n: Navigatie): void {
  try {
    localStorage.setItem(CHEIE, n);
  } catch {
    /* ignorat */
  }
}

/** Locul fără numele pasagerului din paranteză: „Str. X 5, Arad (Ion)" → „Str. X 5, Arad". */
export function locDinText(text: string): string {
  return text.replace(/\s*\([^()]*\)\s*$/, '').trim();
}

/** Mai multe opriri scrise cu „ + " devin locuri separate. */
export function locuri(text: string | undefined): string[] {
  return (text ?? '')
    .split(/\s+\+\s+/)
    .map(locDinText)
    .filter(Boolean);
}

/** Textul trimis către hartă: aeroporturile primesc numele orașului în forma internațională. */
export function interogare(loc: string): string {
  const aero = loc.match(/^aeroport\s+(.+)$/i);
  if (aero) return `${aero[1].trim()} Airport`;
  return loc;
}

export function linkNavigatie(loc: string, nav: Navigatie = navigatieAleasa()): string | undefined {
  // Coordonate (poziție aleasă de șofer): se navighează exact acolo.
  const c = coordonateDin(loc);
  const q = c ? `${c.lat},${c.lon}` : interogare(loc.trim());
  if (!q) return undefined;
  const e = encodeURIComponent(q);
  return nav === 'waze'
    ? `https://waze.com/ul?q=${e}&navigate=yes`
    : `https://www.google.com/maps/dir/?api=1&destination=${e}`;
}

/**
 * Circuitul unei curse de retur, fără calcul de rută: întâi locurile de preluare, apoi cele de lăsare,
 * în ordinea rezervărilor, fără dubluri. Ultimul loc e destinația, restul sunt opriri.
 */
export function circuitRetur(rezervari: { preluare?: string; lasare?: string }[]): string[] {
  const vazute = new Set<string>();
  const lista: string[] = [];
  const adauga = (loc: string) => {
    const cheie = loc.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (cheie && !vazute.has(cheie)) {
      vazute.add(cheie);
      lista.push(loc);
    }
  };
  rezervari.forEach((r) => locuri(r.preluare).forEach(adauga));
  rezervari.forEach((r) => locuri(r.lasare).forEach(adauga));
  return lista;
}

/** Câte opriri intermediare acceptă Google Maps într-un link. */
export const MAX_OPRIRI_GOOGLE = 9;

/**
 * Link pentru un circuit de locuri scrise. Google Maps primește toate locurile, ultimul fiind destinația;
 * Waze acceptă o singură destinație, deci primul loc. `taiate` = câte opriri nu au încăput.
 */
export function linkCircuitLocuri(lista: string[], nav: Navigatie = navigatieAleasa()): { href?: string; taiate: number } {
  if (!lista.length) return { taiate: 0 };
  if (nav === 'waze' || lista.length === 1) return { href: linkNavigatie(lista[0], nav), taiate: nav === 'waze' ? lista.length - 1 : 0 };
  const q = encodeURIComponent;
  const destinatie = lista[lista.length - 1];
  const opriri = lista.slice(0, -1);
  const folosite = opriri.slice(0, MAX_OPRIRI_GOOGLE);
  const puncte = folosite.map((o) => q(interogare(o))).join('%7C');
  return {
    href: `https://www.google.com/maps/dir/?api=1&destination=${q(interogare(destinatie))}&waypoints=${puncte}&travelmode=driving`,
    taiate: opriri.length - folosite.length,
  };
}
