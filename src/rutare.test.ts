import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uitaCacheTomtom } from './cachetomtom';
import { rezumat, uitaKvota } from './kvota';
import { costMatriceTomtom, rute } from './rutare';

const pct = [
  { lat: 45.7, lon: 21.2 },
  { lat: 46.0, lon: 21.3 },
  { lat: 46.2, lon: 20.8 },
];

beforeEach(() => {
  uitaCacheTomtom();
  uitaKvota();
});
afterEach(() => vi.unstubAllGlobals());

/** Un fetch fals pe servicii: răspunsurile se aleg după adresa cerută. */
function simuleaza(raspunsuri: { mapbox?: number; tomtom?: number }) {
  const apeluri: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: { body: string }) => {
    apeluri.push(url.includes('mapbox') ? 'mapbox' : url.includes('tomtom') ? 'tomtom' : 'altul');
    if (url.includes('api.mapbox.com')) {
      const st = raspunsuri.mapbox ?? 200;
      if (st !== 200) return { ok: false, status: st, json: async () => ({}), text: async () => '' };
      if (url.includes('directions-matrix')) return { ok: true, status: 200, json: async () => ({ durations: [[0, 600, 1200], [600, 0, 900], [1200, 900, 0]] }) };
      return { ok: true, status: 200, json: async () => ({ routes: [{ duration: 1200 }] }) };
    }
    const st = raspunsuri.tomtom ?? 200;
    if (st !== 200) return { ok: false, status: st, json: async () => ({}), text: async () => (st === 403 ? 'OVER_TRANSACTION_LIMIT' : '') };
    const corp = JSON.parse(init!.body);
    const data = corp.origins.flatMap((_: unknown, i: number) => corp.destinations.map((__: unknown, j: number) => ({ originIndex: i, destinationIndex: j, ...(i === j && corp.origins.length > 1 ? {} : { routeSummary: { travelTimeInSeconds: 1800 } }) })));
    return { ok: true, status: 200, json: async () => ({ data }) };
  });
  return apeluri;
}

describe('servicii care lucrează împreună', () => {
  it('matricea fără oră: întâi Mapbox, nu atinge cota TomTom', async () => {
    const apeluri = simuleaza({});
    const s = rute({ tomtomCheie: 't', mapboxCheie: 'm' })!;
    const m = await s.matrice(pct);
    expect(m[0][1]).toBe(10);
    expect(apeluri).toEqual(['mapbox']);
    expect(rezumat().find((x) => x.furnizor === 'mapbox')?.folosit).toBe(9);
    expect(rezumat().find((x) => x.furnizor === 'tomtom')?.folosit).toBe(0);
  });
  it('o porțiune la o oră anume: întâi TomTom (trafic prezis)', async () => {
    const apeluri = simuleaza({});
    const s = rute({ tomtomCheie: 't', mapboxCheie: 'm' })!;
    expect(await s.durataLa(pct[0], pct[1], { dateTime: '2030-01-02T09:00:00' })).toBe(30);
    expect(apeluri).toEqual(['tomtom']);
  });
  it('matricea la o oră: Mapbox pe porțiuni, TomTom doar ca rezervă', async () => {
    const apeluri = simuleaza({});
    const s = rute({ tomtomCheie: 't', mapboxCheie: 'm' })!;
    const m = await s.matriceLa(pct, { dateTime: '2030-01-02T09:00:00' });
    expect(m[0][1]).toBe(20);
    expect(new Set(apeluri)).toEqual(new Set(['mapbox']));
    expect(apeluri.length).toBe(6);
  });
  it('TomTom cu cota epuizată (403): trece pe Mapbox și nu-l mai încearcă', async () => {
    const apeluri = simuleaza({ tomtom: 403 });
    const s = rute({ tomtomCheie: 't', mapboxCheie: 'm' })!;
    expect(await s.durataLa(pct[0], pct[1], { dateTime: '2030-01-02T09:00:00' })).toBe(20);
    expect(apeluri).toEqual(['tomtom', 'mapbox']);
    expect(rezumat().find((x) => x.furnizor === 'tomtom')?.blocatPana).toBeGreaterThan(Date.now());
    apeluri.length = 0;
    await s.durataLa(pct[1], pct[2], { dateTime: '2030-01-02T10:00:00' });
    expect(apeluri).toEqual(['mapbox']);
    expect([...s.probleme].some((p) => p.includes('TomTom'))).toBe(true);
  });
  it('Mapbox cade (500): matricea se cere de la TomTom', async () => {
    const apeluri = simuleaza({ mapbox: 500 });
    const s = rute({ tomtomCheie: 't', mapboxCheie: 'm' })!;
    const m = await s.matrice(pct);
    expect(m[0][1]).toBe(30);
    expect(apeluri).toEqual(['mapbox', 'tomtom']);
    // O eroare trecătoare nu oprește serviciul.
    expect(rezumat().find((x) => x.furnizor === 'mapbox')?.blocatPana).toBeUndefined();
  });
  it('ambele cad: eroare clară', async () => {
    simuleaza({ mapbox: 500, tomtom: 500 });
    await expect(rute({ tomtomCheie: 't', mapboxCheie: 'm' })!.matrice(pct)).rejects.toThrow();
  });
  it('fără chei nu există serviciu; costul matricei TomTom se numără ca la ei', () => {
    expect(rute({})).toBeUndefined();
    expect(costMatriceTomtom(4)).toBe(16);
    expect(costMatriceTomtom(8)).toBe(40);
  });
});
