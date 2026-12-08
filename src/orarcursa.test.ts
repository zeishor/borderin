import { describe, expect, it } from 'vitest';
import { orarCursa } from './orarcursa';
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
