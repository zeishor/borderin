import type { Punct } from './types';

/** Poziția telefonului acum, din GPS. Fără permisiune, fără GPS sau după câteva secunde întoarce undefined (se folosește adresa din Setări). */
export function pozitiaCurenta(asteaptaMs = 8000): Promise<Punct | undefined> {
  const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
  if (!geo) return Promise.resolve(undefined);
  return new Promise((ok) => {
    const t = setTimeout(() => ok(undefined), asteaptaMs + 500);
    geo.getCurrentPosition(
      (p) => {
        clearTimeout(t);
        const { latitude, longitude } = p.coords;
        ok(Number.isFinite(latitude) && Number.isFinite(longitude) ? { lat: latitude, lon: longitude } : undefined);
      },
      () => {
        clearTimeout(t);
        ok(undefined);
      },
      // O poziție de acum câteva minute ajunge: nu aștept un GPS nou când se calculează ruta.
      { enableHighAccuracy: false, timeout: asteaptaMs, maximumAge: 5 * 60_000 },
    );
  });
}
