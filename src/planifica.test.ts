import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uitaCacheTomtom } from './cachetomtom';
import { uitaKvota } from './kvota';
import { rute } from './rutare';
import { uitaPrognozele } from './meteo';
import { planifica, punctPornireRetur, rafineaza, reaplica } from './planifica';
import { AEROPORT, AEROPORT_BUD, GRANITA, START, cheiePereche } from './ruta';
import type { Cursa, PlanPreluare, Rezervare } from './types';

const setari = { orsCheie: '', tomtomCheie: 'k', adresaPornire: '', punctGranita: 'Nadlac', diferentaFusOre: 1, oreInainteZbor: 2, minutePreluare: 5, minuteGranita: 20, meteoActiv: true, meteoPrudenta: 1 };
const chei = [START, 'a', GRANITA, AEROPORT];
const durate: Record<string, number> = {};
chei.forEach((x) => chei.forEach((y) => x !== y && (durate[cheiePereche(x, y)] = 20)));
const plan = { opriri: [{ cheie: 'a', adresa: 'A', nume: [], pasageri: 1, punct: { lat: 46, lon: 21 } }], durate, corectii: {}, estimat: false, sursa: 'tomtom' } as unknown as PlanPreluare;
const cursa = { id: 'c', data: '2030-01-15', destinatie: 'Budapesta', plan } as unknown as Cursa;
const coord = { [START]: { lat: 45.7, lon: 21.2 }, a: { lat: 46, lon: 21 }, [GRANITA]: { lat: 46.1, lon: 20.7 }, [AEROPORT]: { lat: 47.4, lon: 19.2 } };
const rez = [{ directie: 'dus', ora: '18:00', zbor: 'FR1' }] as Rezervare[];

function simuleaza(vreme: object | null) {
  const matrice: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: { body: string }) => {
    if (url.includes('routing/matrix')) {
      matrice.push(JSON.parse(init!.body).options);
      return { ok: true, status: 200, json: async () => ({ data: [{ originIndex: 0, destinationIndex: 0, routeSummary: { travelTimeInSeconds: 1800 } }] }) };
    }
    if (!vreme) return { ok: false, status: 500, json: async () => ({}) };
    const timp = ['2030-01-14', '2030-01-15', '2030-01-16'].flatMap((z) => Array.from({ length: 24 }, (_, h) => `${z}T${String(h).padStart(2, '0')}:00`));
    const col = (v: unknown) => timp.map(() => v);
    const v = vreme as Record<string, unknown>;
    return {
      ok: true,
      status: 200,
      json: async () => ({ hourly: { time: timp, temperature_2m: col(v.temp), relative_humidity_2m: col(96), precipitation: col(v.precip), snowfall: col(0), weather_code: col(v.cod), visibility: col(20000), wind_gusts_10m: col(10) } }),
    };
  });
  return matrice;
}
beforeEach(() => {
  uitaCacheTomtom();
  uitaKvota();
});
afterEach(() => {
  vi.unstubAllGlobals();
  uitaPrognozele();
});

describe('durate prezise cu trafic și meteo', () => {
  it('TomTom dă durata la ora fiecărei porțiuni (în viitor, trafic istoric)', async () => {
    const opt = simuleaza({ temp: 12, precip: 0, cod: 1 });
    const r = await rafineaza(plan, coord, cursa, rez, setari, rute({ tomtomCheie: 'k' }));
    // porțiunile traseului: de acasă la A, de la A la graniță, de la graniță la aeroport
    expect([[START, 'a'], ['a', GRANITA], [GRANITA, AEROPORT]].map(([x, y]) => r.durate[cheiePereche(x, y)])).toEqual([30, 30, 30]);
    expect(opt.length).toBeGreaterThan(0);
    expect((opt[0] as { departAt: string; traffic: string }).departAt).toMatch(/^2030-01-1[45]T\d\d:\d\d:00$/);
    expect((opt[0] as { traffic: string }).traffic).toBe('historical');
    expect(r.traficPrezis).toBe(true);
    expect(r.meteo).toEqual({});
  });
  it('polei: duratele cresc cu 30% și planul spune de ce; baza rămâne la dispoziție', async () => {
    simuleaza({ temp: 0, precip: 0.3, cod: 51 });
    const r = await rafineaza(plan, coord, cursa, rez, setari, rute({ tomtomCheie: 'k' }));
    expect(r.durate[cheiePereche('a', GRANITA)]).toBe(39);
    expect(r.meteo?.[cheiePereche('a', GRANITA)]).toMatchObject({ factor: 0.3, normal: 30 });
    expect(r.meteo?.[cheiePereche('a', GRANITA)].motiv).toContain('polei');
  });
  it('meteo oprit sau prognoză indisponibilă: doar traficul', async () => {
    simuleaza(null);
    expect((await rafineaza(plan, coord, cursa, rez, setari, rute({ tomtomCheie: 'k' }))).durate[cheiePereche('a', GRANITA)]).toBe(30);
    simuleaza({ temp: 0, precip: 0.3, cod: 51 });
    const oprit = await rafineaza(plan, coord, cursa, rez, { ...setari, meteoActiv: false }, rute({ tomtomCheie: 'k' }));
    expect(oprit.durate[cheiePereche('a', GRANITA)]).toBe(30);
  });
  it('fără zbor nu are ore: planul rămâne neschimbat', async () => {
    simuleaza({ temp: 0, precip: 0.3, cod: 51 });
    expect(await rafineaza(plan, coord, cursa, [], setari, rute({ tomtomCheie: 'k' }))).toBe(plan);
  });
});

describe('după mutarea unei opriri', () => {
  const chei2 = [START, 'a', 'b', GRANITA, AEROPORT];
  const baza: Record<string, number> = {};
  chei2.forEach((x) => chei2.forEach((y) => x !== y && (baza[cheiePereche(x, y)] = 20)));
  const opr = (cheie: string, lat: number) => ({ cheie, adresa: cheie.toUpperCase(), nume: [], pasageri: 1, punct: { lat, lon: 21 } });
  // ordinea aleasă de șofer: b înaintea lui a; planul vechi are meteo pentru porțiunile vechi
  const mutat = {
    opriri: [opr('b', 46.1), opr('a', 46)],
    durate: { ...baza, [cheiePereche(START, 'a')]: 99 },
    baza,
    meteo: { [cheiePereche(START, 'a')]: { factor: 0.3, motiv: 'vechi', normal: 30 } },
    corectii: {},
    estimat: false,
    sursa: 'tomtom',
    start: coord[START],
    granita: coord[GRANITA],
  } as unknown as PlanPreluare;

  it('păstrează ordinea nouă și recalculează trafic și meteo pentru porțiunile ei', async () => {
    simuleaza({ temp: 0, precip: 0.3, cod: 51 });
    const r = await reaplica(mutat, rez, setari, [], { ...cursa, plan: mutat });
    expect(r.opriri.map((o) => o.cheie)).toEqual(['b', 'a']);
    const noi = [[START, 'b'], ['b', 'a'], ['a', GRANITA], [GRANITA, AEROPORT]].map(([x, y]) => cheiePereche(x, y));
    expect(noi.map((k) => r.durate[k])).toEqual([39, 39, 39, 39]);
    expect(Object.keys(r.meteo ?? {}).sort()).toEqual([...noi].sort());
    // porțiunea veche nu mai e pe traseu: revine la durata obișnuită, nu rămâne cea veche
    expect(r.durate[cheiePereche(START, 'a')]).toBe(20);
  });
});

describe('poziții alese de șofer', () => {
  it('o poziție memorată pentru adresă are prioritate și nu se mai caută pe hartă', async () => {
    const fetch = vi.fn(async (_u: string, init?: { body: string }) => ({
      ok: true,
      status: 200,
      json: async () => ({ results: [], data: init ? [{ originIndex: 0, destinationIndex: 0, routeSummary: { travelTimeInSeconds: 600 } }] : [] }),
    }));
    vi.stubGlobal('fetch', fetch);
    const rezervare = { directie: 'dus', ora: '18:00', zbor: 'FR1', preluare: 'MOTELUTU-MOSNITA NOUA', nume: 'A', pasageri: 1, telefoane: [] } as unknown as Rezervare;
    const l = (nume: string, lat: number, lon: number) => ({ nume, ascii: nume, judet: '', lat, lon, pop: 1 });
    const baza = [l('Mosnita Noua', 45.7, 21.3), l('Timisoara', 45.75, 21.23), l('Nadlac', 46.17, 20.75)];
    const memorat = { 'motelutu mosnita noua': { lat: 45.71, lon: 21.31, eticheta: 'Motelul Tu' } };
    const p = await planifica([rezervare], { ...setari, adresaPornire: '', punctGranita: 'Nadlac', pozitiiAdrese: memorat } as never, baza);
    const oprire = p.opriri[0];
    expect(oprire).toMatchObject({ aprox: false, ales: true, gasit: 'Motelul Tu', punct: { lat: 45.71, lon: 21.31 } });
    // Nicio căutare de adresă pentru ea (doar pentru punctul de plecare și graniță).
    expect(fetch.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('MOTELUTU') || u.includes('Motelutu')).length).toBe(0);
  });
});


describe('punctul de plecare', () => {
  const rezervare = { directie: 'dus', ora: '18:00', zbor: 'FR1', preluare: 'Mosnita Noua', nume: 'A', pasageri: 1, telefoane: [] } as unknown as Rezervare;
  const l = (nume: string, lat: number, lon: number) => ({ nume, ascii: nume, judet: '', lat, lon, pop: 1 });
  const baza = [l('Mosnita Noua', 45.7, 21.3), l('Timisoara', 45.75, 21.23), l('Nadlac', 46.17, 20.75)];
  const cuGps = (lat: number, lon: number) =>
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: lat, longitude: lon } }) } });
  const faraGps = () => vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (_ok: unknown, nu: () => void) => nu() } });

  afterEach(() => vi.unstubAllGlobals());

  it('pornește din locația curentă, nu din adresa din Setări', async () => {
    cuGps(45.9, 21.5);
    const p = await planifica([rezervare], { ...setari, adresaPornire: 'Giroc', punctGranita: 'Nadlac', tomtomCheie: '' } as never, baza);
    expect(p.start).toEqual({ lat: 45.9, lon: 21.5 });
    expect(p.startGasit).toBe('locația curentă');
    expect(p.startAprox).toBe(false);
  });

  it('fără GPS sau cu locația dezactivată în Setări, pornește din adresa din Setări', async () => {
    faraGps();
    const refuz = await planifica([rezervare], { ...setari, adresaPornire: 'Timisoara', punctGranita: 'Nadlac', tomtomCheie: '' } as never, baza);
    expect(refuz.startGasit).not.toBe('locația curentă');
    expect(refuz.start).not.toEqual({ lat: 45.9, lon: 21.5 });
    cuGps(45.9, 21.5);
    const oprit = await planifica([rezervare], { ...setari, pornireDinLocatie: false, adresaPornire: 'Timisoara', punctGranita: 'Nadlac', tomtomCheie: '' } as never, baza);
    expect(oprit.start).not.toEqual({ lat: 45.9, lon: 21.5 });
  });
});

describe('planul cu adresă de destinație (hotel)', () => {
  it('fără servicii de rute: hotelul intră în plan, în matrice și în orar, înainte sau după aeroport', async () => {
    vi.unstubAllGlobals();
    const l = (nume: string, lat: number, lon: number) => ({ nume, ascii: nume, judet: '', lat, lon, pop: 1 });
    const baza = [l('Timisoara', 45.75, 21.23), l('Nadlac', 46.17, 20.75)];
    const rezervari = [
      { directie: 'dus', ora: '18:00', zbor: 'FR1', preluare: 'Timisoara', lasare: 'Aeroport Budapesta', pasageri: 1, nume: 'A', telefoane: [] },
      { directie: 'dus', ora: '12:00', preluare: 'Timisoara', lasare: 'Hotel Exemplu, Budapesta', pasageri: 1, nume: 'B', telefoane: [] },
    ] as unknown as Rezervare[];
    const setariFaraChei = { ...setari, tomtomCheie: '' };
    const p = await planifica(rezervari, setariFaraChei, baza, undefined, { id: 'c', data: '2030-01-15', destinatie: 'Budapesta' } as unknown as Cursa);
    expect(p.destinatii).toHaveLength(1);
    expect(p.destinatii![0]).toMatchObject({ adresa: 'Hotel Exemplu, Budapesta', ora: '12:00', aprox: true });
    const h = p.destinatii![0].cheie;
    expect(p.durate[cheiePereche(GRANITA, h)]).toBeGreaterThan(0);
    expect(p.durate[cheiePereche(h, AEROPORT)]).toBeGreaterThan(0);
    expect(p.durate[cheiePereche(AEROPORT, h)]).toBeGreaterThan(0);
  });
});

describe('punct de pornire la retur', () => {
  const aici = { lat: 46.77, lon: 23.59 };
  const setari = { pornireRetur: undefined } as Parameters<typeof punctPornireRetur>[0];
  it('implicit aeroportul din Budapesta', async () => {
    const r = await punctPornireRetur(setari, undefined, [], async () => aici);
    expect(r.punct).toEqual(AEROPORT_BUD);
  });
  it('poziția curentă dacă e aleasă; fără ea cade pe aeroport', async () => {
    const s = { ...setari, pornireRetur: 'locatie' as const };
    expect((await punctPornireRetur(s, undefined, [], async () => aici)).punct).toEqual(aici);
    expect((await punctPornireRetur(s, undefined, [], async () => undefined)).punct).toEqual(AEROPORT_BUD);
  });
  it('adresă fixă fără text completat cade pe aeroport', async () => {
    const s = { ...setari, pornireRetur: 'adresa' as const, adresaPornireRetur: '  ' };
    expect((await punctPornireRetur(s, undefined, [], async () => aici)).punct).toEqual(AEROPORT_BUD);
  });
});
