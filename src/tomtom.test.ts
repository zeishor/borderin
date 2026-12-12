import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uitaCacheTomtom } from './cachetomtom';
import { alegeLoc, alegeRezultat, candidate, cautaAdresa, durataLa, matrice, seRegaseste } from './tomtom';

const r = (type: string, streetName: string, municipality: string, extra: object = {}) => ({
  type,
  position: { lat: 45.7, lon: 21.2 },
  address: { streetName, municipality, freeformAddress: `${streetName}, ${municipality}` },
  ...extra,
});

beforeEach(uitaCacheTomtom);
afterEach(() => vi.unstubAllGlobals());

describe('rezultate TomTom', () => {
  it('preferă strada cerută, cu număr, din localitatea cerută', () => {
    const g = alegeRezultat([r('Street', 'Strada Exemplu', 'Timișoara'), r('Point Address', 'Strada Exemplu', 'Timișoara', { position: { lat: 1, lon: 2 } })], 'Timisoara', 'Strada Exemplu');
    expect(g).toMatchObject({ precis: true, lat: 1, lon: 2 });
  });
  it('altă stradă sau altă localitate nu e precisă', () => {
    expect(alegeRezultat([r('Street', 'Strada Altceva', 'Timișoara')], 'Timisoara', 'Strada Exemplu')?.precis).toBe(false);
    expect(alegeRezultat([r('Street', 'Strada Exemplu', 'București')], 'Timisoara', 'Strada Exemplu')).toBeUndefined();
  });
});

describe('cereri TomTom', () => {
  it('geocodarea caută în România și întoarce primul rezultat precis', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ results: [r('Point Address', 'Strada Exemplu', 'Arad')] }) }));
    vi.stubGlobal('fetch', fetch);
    const g = await cautaAdresa(['Strada Exemplu 5, Arad'], 'Arad', 'Strada Exemplu', 'k');
    expect(g?.precis).toBe(true);
    const url = String((fetch.mock.calls[0] as unknown[])[0]);
    expect(url).toContain('countrySet=RO');
    expect(url).toContain('Strada%20Exemplu%205%2C%20Arad.json');
  });
  it('matricea: minute din secunde, null unde nu există drum, pe bucăți dacă e mare', async () => {
    const cereri: any[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => {
      const corp = JSON.parse(init.body);
      cereri.push(corp);
      const data = corp.origins.flatMap((_: unknown, i: number) =>
        corp.destinations.map((__: unknown, j: number) => ({ originIndex: i, destinationIndex: j, ...(i === j ? {} : { routeSummary: { travelTimeInSeconds: 600 } }) })),
      );
      return { ok: true, status: 200, json: async () => ({ data }) };
    });
    const pct = Array.from({ length: 3 }, (_, i) => ({ lat: 45 + i, lon: 21 }));
    const m = await matrice(pct, 'k');
    expect(m).toEqual([[null, 10, 10], [10, null, 10], [10, 10, null]]);
    expect(cereri[0].options).toMatchObject({ traffic: 'historical', travelMode: 'car', departAt: 'any' });
    cereri.length = 0;
    const mari = Array.from({ length: 30 }, (_, i) => ({ lat: 45 + i / 100, lon: 21 }));
    expect((await matrice(mari, 'k')).length).toBe(30);
    expect(cereri.length).toBe(5);
  });
  it('matricea la o oră anume: trafic istoric cu departAt, pe bucăți de 100 de celule', async () => {
    const cereri: any[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: { body: string }) => {
      const corp = JSON.parse(init.body);
      cereri.push(corp);
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    });
    const pct = Array.from({ length: 12 }, (_, i) => ({ lat: 45 + i / 100, lon: 21 }));
    await matrice(pct, 'k', { dateTime: '2030-01-15T08:00:00' });
    expect(cereri[0].options).toMatchObject({ departAt: '2030-01-15T08:00:00', traffic: 'historical' });
    expect(cereri.length).toBe(2); // 12 puncte: 8 rânduri (96 celule) + 4
    await matrice(pct.slice(0, 3), 'k', 'acum');
    expect(cereri[2].options).toMatchObject({ departAt: 'now', traffic: 'live' });
  });
  it('cheie refuzată → mesaj clar', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 403, json: async () => ({}) }));
    await expect(matrice([{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }], 'k')).rejects.toThrow(/Cheia TomTom/);
  });
});

describe('cache TomTom', () => {
  const pct = Array.from({ length: 3 }, (_, i) => ({ lat: 45 + i, lon: 21 }));
  const raspuns = (corp: any) => ({
    data: corp.origins.flatMap((_: unknown, i: number) => corp.destinations.map((__: unknown, j: number) => ({ originIndex: i, destinationIndex: j, ...(i === j ? {} : { routeSummary: { travelTimeInSeconds: 600 } }) }))),
  });
  it('aceeași matrice nu se cere a doua oară; altă oră sau alte puncte da', async () => {
    const fetch = vi.fn(async (_u: string, init: { body: string }) => ({ ok: true, status: 200, json: async () => raspuns(JSON.parse(init.body)) }));
    vi.stubGlobal('fetch', fetch);
    const m1 = await matrice(pct, 'k');
    expect(await matrice(pct, 'k')).toEqual(m1);
    expect(fetch).toHaveBeenCalledTimes(1);
    await matrice(pct, 'k', { dateTime: '2030-01-02T09:00:00' });
    expect(fetch).toHaveBeenCalledTimes(2);
    // 09:10 cade în aceeași găleată de 15 minute cu 09:00
    await matrice(pct, 'k', { dateTime: '2030-01-02T09:10:00' });
    expect(fetch).toHaveBeenCalledTimes(2);
    await matrice(pct.slice(0, 2).concat({ lat: 50, lon: 20 }), 'k');
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('durata unei porțiuni se ia din matricea deja cerută la aceeași oră', async () => {
    const fetch = vi.fn(async (_u: string, init: { body: string }) => ({ ok: true, status: 200, json: async () => raspuns(JSON.parse(init.body)) }));
    vi.stubGlobal('fetch', fetch);
    const cand = { dateTime: '2030-01-02T09:00:00' };
    await matrice(pct, 'k', cand);
    expect(await durataLa(pct[0], pct[1], cand, 'k')).toBe(10);
    expect(fetch).toHaveBeenCalledTimes(1);
    await durataLa(pct[0], pct[1], { dateTime: '2030-01-02T11:00:00' }, 'k');
    await durataLa(pct[0], pct[1], { dateTime: '2030-01-02T11:00:00' }, 'k');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('adresa căutată o dată nu se mai caută', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ results: [r('Point Address', 'Strada Exemplu', 'Arad')] }) }));
    vi.stubGlobal('fetch', fetch);
    await cautaAdresa(['Strada Exemplu 5, Arad'], 'Arad', 'Strada Exemplu', 'k');
    await cautaAdresa(['Strada Exemplu 5, Arad'], 'Arad', 'Strada Exemplu', 'k');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('o eroare nu se pune în cache', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 429, json: async () => ({}) }));
    await expect(matrice(pct, 'k')).rejects.toThrow();
    const fetch = vi.fn(async (_u: string, init: { body: string }) => ({ ok: true, status: 200, json: async () => raspuns(JSON.parse(init.body)) }));
    vi.stubGlobal('fetch', fetch);
    await matrice(pct, 'k');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('adrese care nu sunt străzi', () => {
  const poi = (nume: string, adresa: string, extra: object = {}) => ({
    type: 'POI',
    position: { lat: 46.17, lon: 21.3 },
    poi: { name: nume },
    address: { freeformAddress: adresa, municipality: 'Arad', ...extra },
  });
  it('un loc din localitatea cerută, cu toate cuvintele, e precis', () => {
    const g = alegeLoc([poi('Petrom', 'Strada Test 1, Podgoria, Arad'), poi('Petrom', 'Strada Alta 2, Centru, Arad')], 'Arad', ['podgoria', 'petrom']);
    expect(g).toMatchObject({ precis: true });
    expect(g?.eticheta).toContain('Podgoria');
  });
  it('mai multe locuri la fel: nu alege la întâmplare', () => {
    const g = alegeLoc([poi('Petrom', 'Strada A, Arad'), poi('Petrom', 'Strada B, Arad')], 'Arad', ['petrom', 'podgoria']);
    expect(g?.precis).toBe(false);
  });
  it('alt oraș nu contează', () => {
    expect(alegeLoc([poi('Petrom', 'Strada A, Oradea', { municipality: 'Oradea' })], 'Arad', ['petrom'])).toBeUndefined();
  });
  it('„Podgoria Petrom Arad": întâi adresele, apoi căutarea liberă de locuri', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      urls.push(u);
      return { ok: true, status: 200, json: async () => ({ results: u.includes('/geocode/') ? [] : [poi('Petrom', 'Strada Test 1, Podgoria, Arad')] }) };
    });
    const g = await cautaAdresa(['Strada Podgoria Petrom, Arad', 'Podgoria Petrom, Arad'], 'Arad', 'Strada Podgoria Petrom', 'k');
    expect(g?.precis).toBe(true);
    expect(urls.some((u) => u.includes('/search/2/search/'))).toBe(true);
  });
});

describe('drumuri județene', () => {
  it('„DJ592" se recunoaște și ca „Drumul Județean 592" sau „DJ 592"', () => {
    for (const nume of ['DJ592', 'DJ 592', 'Drumul Județean 592']) {
      expect(alegeRezultat([r('Point Address', nume, 'Moșnița Nouă')], 'Mosnita Noua', 'DJ592')?.precis).toBe(true);
    }
    expect(alegeRezultat([r('Point Address', 'DJ593', 'Moșnița Nouă')], 'Mosnita Noua', 'DJ592')?.precis).toBe(false);
  });
});

describe('locuri cu nume scris greșit', () => {
  const poi = (nume: string, adresa: string) => ({ type: 'POI', position: { lat: 45.7, lon: 21.3 }, poi: { name: nume }, address: { freeformAddress: adresa, municipality: 'Moșnița Nouă' } });
  it('„motelutu" găsește „Motelul Tu"', () => {
    expect(seRegaseste('motelutu', 'motelul tu mosnita noua')).toBe(true);
    expect(seRegaseste('petrom', 'omv strada test')).toBe(false);
    const g = alegeLoc([poi('Motelul Tu', 'DJ592 470, Moșnița Nouă'), poi('Benzinărie', 'DJ592 1, Moșnița Nouă')], 'Mosnita Noua', ['motelutu']);
    expect(g).toMatchObject({ precis: true });
    expect(g?.eticheta).toContain('Motelul Tu');
  });
  it('căutarea liberă cere toleranță la greșeli', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      urls.push(u);
      return { ok: true, status: 200, json: async () => ({ results: [] }) };
    });
    await cautaAdresa(['Strada Motelutu, Mosnita Noua'], 'Mosnita Noua', 'Strada Motelutu', 'k');
    expect(urls.find((u) => u.includes('/search/2/search/'))).toContain('maxFuzzyLevel=3');
  });
});

describe('lista de rezultate pentru alegere', () => {
  it('adrese și locuri, din localitatea cerută întâi, fără dubluri', async () => {
    vi.stubGlobal('fetch', async (u: string) => {
      const adresa = (lat: number, mun: string) => ({ type: 'Point Address', position: { lat, lon: 21.3 }, address: { freeformAddress: `DJ592 ${lat}, ${mun}`, municipality: mun } });
      const loc = { type: 'POI', position: { lat: 45.71, lon: 21.3 }, poi: { name: 'Motelul Tu' }, address: { freeformAddress: 'DJ592 470, Moșnița Nouă', municipality: 'Moșnița Nouă' } };
      const rezultate = u.includes('/geocode/') ? [adresa(45.9, 'Alt Sat'), adresa(45.7, 'Moșnița Nouă')] : [loc, adresa(45.7, 'Moșnița Nouă')];
      return { ok: true, status: 200, json: async () => ({ results: rezultate }) };
    });
    const l = await candidate(['Strada Motelutu, Mosnita Noua'], 'Mosnita Noua', 'Strada Motelutu', 'k');
    expect(l.length).toBe(3);
    expect(l[0].eticheta).toContain('Moșnița Nouă');
    expect(l.map((x) => x.eticheta).some((e) => e.startsWith('Motelul Tu'))).toBe(true);
    expect(l[l.length - 1].eticheta).toContain('Alt Sat');
  });
});

