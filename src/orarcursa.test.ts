import { describe, expect, it } from 'vitest';
import { orarCursa } from './orarcursa';
import { cheieAdresa } from './ruta';
import { AEROPORT, GRANITA, START } from './ruta';
import type { Cursa, PlanPreluare, Rezervare } from './types';

const setari = { diferentaFusOre: 1, oreInainteZbor: 2, minutePreluare: 5, minuteGranita: 20 };
const chei = [START, 'a', GRANITA, AEROPORT];
const durate: Record<string, number> = {};
chei.forEach((x) => chei.forEach((y) => x !== y && (durate[`${x}>${y}`] = 20)));
const cursa = (plan: Partial<PlanPreluare> = {}) =>
  ({ id: 'c', data: '2026-12-07', destinatie: 'Budapesta', plan: { opriri: [{ cheie: 'a' }], durate, corectii: {}, estimat: false, ...plan } }) as unknown as Cursa;
const zbor = (ora: string) => ({ directie: 'dus', ora, zbor: 'FR1' }) as Rezervare;

describe('orarul din ora primului zbor', () => {
  it('zbor 18:00 la Budapesta = 19:00 în România; trebuie la aeroport cu 2 h înainte; granița cu 20 min de drum până acolo', () => {
    const r = orarCursa(cursa(), [zbor('18:00')], setari);
    expect(r.zbor).toBe(19 * 60);
    expect(r.tinta).toBe(17 * 60);
    expect(r.iesire).toBe(16 * 60 + 40); // 17:00 − 20 min
    expect(r.orar?.opriri[0].ora).toBe(16 * 60 + 40 - 20 - 20 - 5);
  });
  it('fără zbor în rezervări folosește ora scrisă în plan; fără niciuna, nu are orar', () => {
    const scris = orarCursa(cursa({ zbor: '18:00' }), [], setari);
    expect(scris).toMatchObject({ zborScris: true, zbor: 19 * 60 });
    expect(scris.orar).toBeDefined();
    expect(orarCursa(cursa(), [], setari).orar).toBeUndefined();
  });
  it('ora de la dus se ia drept zbor și când mesajul nu are cod de zbor', () => {
    const r = orarCursa(cursa(), [{ directie: 'dus', ora: '18:00' } as Rezervare, { directie: 'retur', ora: '05:00' } as Rezervare], setari);
    expect(r).toMatchObject({ zborScris: false, zbor: 19 * 60 });
  });
  it('zborul din rezervări are prioritate față de cel scris', () => {
    expect(orarCursa(cursa({ zbor: '06:00' }), [zbor('18:00')], setari)).toMatchObject({ zborScris: false, zbor: 19 * 60 });
  });
});

describe('ora de plecare aleasă de șofer', () => {
  it('orele se calculează înainte de la ea, cu aceleași durate', () => {
    // plecare 08:30; 20 min până la A (sosire 08:50), 5 min preluare, 20 până la graniță (09:15), +20 graniță, +20 aeroport
    const r = orarCursa(cursa({ plecare: '08:30' }), [zbor('18:00')], setari);
    expect(r.plecareAleasa).toBe(true);
    expect(r.orar?.plecare).toBe(8 * 60 + 30);
    expect(r.orar?.opriri[0].ora).toBe(8 * 60 + 50);
    expect(r.orar?.granita).toBe(9 * 60 + 15 + 0);
    expect(r.orar?.iesire).toBe(9 * 60 + 35);
    expect(r.orar?.aeroport).toBe(9 * 60 + 55);
  });
  it('plecarea calculată din zbor rămâne la dispoziție pentru comparație', () => {
    const r = orarCursa(cursa({ plecare: '06:00' }), [zbor('18:00')], setari);
    expect(r.plecareCalculata).toBe(16 * 60 + 40 - 20 - 20 - 5 - 20);
  });
  it('merge și fără oră de zbor, dacă ai ales plecarea', () => {
    const r = orarCursa(cursa({ plecare: '08:30' }), [], setari);
    expect(r.orar?.opriri[0].ora).toBe(8 * 60 + 50);
  });
});

describe('adresă de destinație (hotel) pe lângă aeroport', () => {
  // Granița → hotel 30 min, hotel → aeroport 20 min, granița → aeroport 40, aeroport → hotel 20; restul 20.
  const H = cheieAdresa('Hotel Exemplu');
  const ch = [START, 'a', GRANITA, AEROPORT, H];
  const dur: Record<string, number> = {};
  ch.forEach((x) => ch.forEach((y) => x !== y && (dur[`${x}>${y}`] = 20)));
  Object.assign(dur, { [`${GRANITA}>${H}`]: 30, [`${H}>${AEROPORT}`]: 20, [`${GRANITA}>${AEROPORT}`]: 40, [`${AEROPORT}>${H}`]: 20 });
  const hotel = { cheie: H, adresa: 'Hotel Exemplu', nume: [], pasageri: 1, ora: '12:00' };
  const c = (plan: Partial<PlanPreluare> = {}) =>
    ({ id: 'c', data: '2026-12-07', destinatie: 'Budapesta', plan: { opriri: [{ cheie: 'a' }], durate: dur, corectii: {}, estimat: false, destinatii: [hotel], ...plan } }) as unknown as Cursa;
  const rezHotel = { directie: 'dus', ora: '12:00', lasare: 'Hotel Exemplu' } as Rezervare;
  const rezZbor = { directie: 'dus', ora: '14:20', lasare: 'Aeroport Budapesta', zbor: 'FR1' } as Rezervare;

  it('hotelul la 12:00 (ora Ungariei) = 13:00 în România; granița se trece cu 30 min înainte (adresa e prima)', () => {
    const r = orarCursa(c(), [rezHotel], setari);
    // fără zbor: nicio țintă la aeroport; hotelul hotărăște. 13:00 − 30 = 12:30
    expect(r.zbor).toBeUndefined();
    expect(r.iesire).toBe(12 * 60 + 30);
    expect(r.orar?.dupa).toEqual([{ cheie: H, ora: 13 * 60 }, { cheie: AEROPORT, ora: 13 * 60 + 25 }]);
  });
  it('zbor 14:20 + hotel 12:00: cel mai strâns hotărăște (aici zborul cere 15:20−2h = 14:20 la aeroport, hotelul 13:00)', () => {
    const r = orarCursa(c(), [rezHotel, rezZbor], setari);
    expect(r.tinta).toBe(15 * 60 + 20 - 120);
    // hotel: 13:00 − 30 = 12:30; aeroport via hotel: 13:20 − (30+5+20) = 12:25 → 12:25
    expect(r.iesire).toBe(12 * 60 + 25);
    expect(r.orar!.aeroport).toBeLessThanOrEqual(r.tinta!);
  });
  it('ora dorită schimbată în plan mută ieșirea și preluările', () => {
    const r = orarCursa(c({ sosiri: { [H]: '10:00' } }), [rezHotel], setari);
    expect(r.iesire).toBe(10 * 60 + 30);
    expect(r.orar?.dupa[0]).toEqual({ cheie: H, ora: 11 * 60 });
  });
  it('aeroportul înainte de adresă: adresa e ultima și ora ei hotărăște ieșirea', () => {
    const r = orarCursa(c({ adreseDupaAeroport: true }), [rezHotel, rezZbor], setari);
    // aeroport 40 min + 5 + aeroport→hotel 20 = 65; hotel 13:00 → 11:55 → 11:55; aeroport: 14:20+... tinta 13:20 − 40 = 12:40
    expect(r.iesire).toBe(11 * 60 + 55);
    expect(r.orar?.dupa.map((x) => x.cheie)).toEqual([AEROPORT, H]);
    expect(r.orar?.dupa[1].ora).toBe(13 * 60);
  });
  it('fără destinații în plan: ca înainte (hotelul se socotește un zbor mai târziu)', () => {
    const r = orarCursa(c({ destinatii: undefined }), [rezHotel], setari);
    expect(r.zbor).toBe(13 * 60 + 120);
  });
});
