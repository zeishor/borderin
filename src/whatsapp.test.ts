import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aeroporturi, gasesteAeroporturi } from './aeroporturi';
import { esteDeja, msDinLocal, stareChipZbor, zboruriDeUrmarit, zilaListei } from './whatsapp';

describe('ziua listei', () => {
  it('lista trimisă azi (ora României) e pentru mâine', () => {
    expect(zilaListei('2026-12-17T12:28:00.000Z')).toBe('2026-12-18');
  });
  it('după miezul nopții în România, data României e cea următoare', () => {
    // 22:30 UTC = 00:30 în România, deja 18 dec.
    expect(zilaListei('2026-12-17T22:30:00.000Z')).toBe('2026-12-19');
  });
  it('vara se ține cont de ora de vară', () => {
    expect(zilaListei('2026-07-01T21:30:00.000Z')).toBe('2026-07-03');
  });
});

describe('sincronizare', () => {
  beforeEach(() => vi.resetModules());
  it('fără token nu face nimic', async () => {
    const { sincronizeaza } = await import('./whatsapp');
    expect(await sincronizeaza()).toBeUndefined();
  });
});

describe('esteDeja', () => {
  const linie = 'Ion Test\t0700111222\t2099-05-01\tTimisoara - Budapesta\tFR1234 10:00\t50 euro';
  it('recunoaște o rezervare deja adăugată după telefon și zi', () => {
    const rez = { id: 'r', cursaId: 'c', telefoane: [{ numar: '0700 111 222' }], textOriginal: 'altceva' } as never;
    const cursa = { id: 'c', data: '2099-05-01' } as never;
    expect(esteDeja(linie, [rez], [cursa])).toBe(true);
    expect(esteDeja(linie, [], [])).toBe(false);
  });
  it('ignoră rezervările din zile trecute', () => {
    expect(esteDeja(linie.replace('2099-05-01', '2020-05-01'), [], [])).toBe(true);
  });
});

describe('zboruri de urmărit', () => {
  it('ora locală a Budapestei devine UTC, iarna și vara', () => {
    expect(new Date(msDinLocal('2026-12-20', '07:25')).toISOString()).toBe('2026-12-20T06:25:00.000Z');
    expect(new Date(msDinLocal('2026-07-20', '07:25')).toISOString()).toBe('2026-07-20T05:25:00.000Z');
  });

  it('ia doar returul din jurul zilei de azi, o dată pe zbor, cu durata din aeroporturi', async () => {
    const acum = Date.parse('2026-12-20T10:00:00Z');
    const curse = [
      { id: 'c1', data: '2026-12-20' },
      { id: 'c2', data: '2026-12-10' },
    ] as never[];
    const r = (id: string, cursaId: string, extra: object) => ({ id, cursaId, directie: 'retur', ora: '14:00', zbor: 'fr 3826', orasZbor: 'Cagliari', ...extra }) as never;
    const { zboruri: lista } = await zboruriDeUrmarit(
      [r('1', 'c1', {}), r('2', 'c1', {}), r('3', 'c1', { directie: 'dus' }), r('4', 'c2', {}), r('5', 'c1', { zbor: undefined }), r('6', 'c1', { zbor: 'prost', ora: undefined })],
      curse,
      acum,
    );
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ zbor: 'FR3826', data: '2026-12-20', sosire: 'BUD', aterizareMs: Date.parse('2026-12-20T13:00:00Z') });
    expect(lista[0].durataMin).toBeGreaterThanOrEqual(120);
    expect(lista[0].durataMin).toBeLessThanOrEqual(165);
  });

  it('culoarea și minutele chipului', () => {
    const baza = { id: 'x', plecat: true, sursa: 'Test' } as const;
    const stare = (extra: object) => stareChipZbor({ ...baza, status: 'in-zbor', ...extra } as never, Date.parse('2026-12-20T06:00:00Z'));
    expect(stare({ estimat: '2026-12-20T07:45', intarziere: 20 })).toMatchObject({ clasa: 'rosu', delta: '+20' });
    expect(stare({ estimat: '2026-12-20T07:34', intarziere: 9 })).toMatchObject({ clasa: 'verde', delta: '+9' });
    expect(stare({ estimat: '2026-12-20T07:20', intarziere: -5 })).toMatchObject({ clasa: 'verde', delta: '−5' });
    expect(stare({ estimat: '2026-12-20T07:25', intarziere: 0 })).toEqual(expect.objectContaining({ clasa: 'verde', delta: undefined }));
    expect(stare({ status: 'aterizat', estimat: '2026-12-20T07:22', intarziere: -3 }).titlu).toContain('Aterizat 07:22');
    // Înainte de decolare, dacă există o estimare, chipul se colorează deja (se actualizează la următoarele verificări).
    expect(stare({ status: 'programat', plecat: false, estimat: '2026-12-20T07:40', intarziere: 15 })).toMatchObject({ clasa: 'rosu', delta: '+15' });
    expect(stare({ status: 'programat', plecat: false, estimat: '2026-12-20T07:25', intarziere: 0 }).titlu).toContain('Estimare înainte de decolare');
    expect(stare({ plecat: false, estimat: undefined, intarziere: undefined }).clasa).toBe('gri');
    expect(stare({ estimat: undefined, intarziere: undefined }).clasa).toBe('gri');
    expect(stare({ status: 'anulat' })).toMatchObject({ clasa: 'rosu', delta: 'anulat' });
    expect(stareChipZbor(undefined).clasa).toBe('gri');
  });

  it('estimarea a trecut și avionul nu e confirmat aterizat (ex. deviat): chip roșu „neconfirmat”', () => {
    const i = { id: 'x', plecat: true, sursa: 'Test', status: 'programat', estimat: '2026-12-28 08:59', intarziere: -11 } as never;
    // 08:59 Budapesta = 07:59 UTC
    expect(stareChipZbor(i, Date.parse('2026-12-28T07:55:00Z'))).toMatchObject({ clasa: 'verde', delta: '−11' });
    expect(stareChipZbor(i, Date.parse('2026-12-28T08:08:00Z'))).toMatchObject({ clasa: 'verde' });
    const trecut = stareChipZbor(i, Date.parse('2026-12-28T08:20:00Z'));
    expect(trecut).toMatchObject({ clasa: 'rosu', delta: 'neconfirmat' });
    expect(trecut.titlu).toContain('08:59');
    expect(stareChipZbor({ ...(i as object), status: 'aterizat' } as never, Date.parse('2026-12-28T08:20:00Z')).clasa).toBe('verde');
  });
});

describe('rezervări de retur fără cod de zbor', () => {
  const acum = Date.parse('2026-12-20T10:00:00Z');
  const curse = [{ id: 'c1', data: '2026-12-20' }] as never[];
  const r = (id: string, extra: object) => ({ id, cursaId: 'c1', directie: 'retur', ora: '14:00', ...extra }) as never;

  it('trimite scriptului aeroporturile orașului și ora aterizării, doar pentru returul fără cod', async () => {
    const { zboruri, cautari, necautate } = await zboruriDeUrmarit(
      [r('1', { orasZbor: 'Bristol' }), r('2', { orasZbor: 'Cagliari', zbor: 'FR 1' }), r('3', { orasZbor: 'Bristol', directie: 'dus' }), r('4', {}), r('5', { orasZbor: 'Bristol', ora: undefined }), r('6', { orasZbor: 'xyzabc' })],
      curse,
      acum,
    );
    expect(cautari).toEqual([{ rid: '1', aterizareMs: Date.parse('2026-12-20T13:00:00Z'), aeroporturi: ['BRS'] }]);
    expect(necautate).toEqual([{ motiv: 'fără oraș' }, { motiv: 'fără oră' }, { motiv: 'oraș necunoscut', oras: 'xyzabc' }]);
    expect(zboruri.map((z) => z.zbor)).toEqual(['FR1']);
  });

  it('un cod găsit automat se urmărește după ora lui programată, nu după cea din rezervare', async () => {
    const acum = Date.parse('2026-12-20T10:00:00Z');
    const lista = await zboruriDeUrmarit(
      [{ id: '1', cursaId: 'c1', directie: 'retur', ora: '21:30', zbor: 'FR1421', zborOraProgramata: '21:50' } as never],
      [{ id: 'c1', data: '2026-12-20' }] as never[],
      acum,
    );
    expect(lista.zboruri[0].aterizareMs).toBe(Date.parse('2026-12-20T20:50:00Z'));
  });

  it('rezervările de ieri sau deja aterizate nu se caută și nu apar ca „necăutate”', async () => {
    const acum = Date.parse('2026-12-20T20:00:00Z'); // 21:00 la Budapesta
    const c = [{ id: 'ieri', data: '2026-12-19' }, { id: 'azi', data: '2026-12-20' }] as never[];
    const rr = (id: string, cursaId: string, extra: object) => ({ id, cursaId, directie: 'retur', ora: '14:00', orasZbor: 'Basel', ...extra }) as never;
    const { cautari, necautate } = await zboruriDeUrmarit(
      [rr('1', 'ieri', {}), rr('2', 'ieri', { orasZbor: 'xyzabc' }), rr('3', 'ieri', { ora: undefined }), rr('4', 'azi', {}), rr('5', 'azi', { ora: '23:00' }), rr('6', 'azi', { ora: '23:30', orasZbor: 'xyzabc' })],
      c,
      acum,
    );
    expect(cautari.map((x) => x.rid)).toEqual(['5']);
    expect(necautate).toEqual([{ motiv: 'oraș necunoscut', oras: 'xyzabc' }]);
  });

  it('un oraș cu mai multe aeroporturi le dă pe toate; un cod IATA doar pe el', async () => {
    const l = await aeroporturi();
    const londra = gasesteAeroporturi(l, 'London').map((a) => a.iata);
    expect(londra).toEqual(expect.arrayContaining(['LHR', 'LGW']));
    expect(gasesteAeroporturi(l, 'STN').map((a) => a.iata)).toEqual(['STN']);
    expect(gasesteAeroporturi(l, 'xyzabc')).toEqual([]);
  });
});
