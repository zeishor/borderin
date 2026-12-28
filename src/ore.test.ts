import { describe, expect, it } from 'vitest';
import { esteZbor, oreSugerate, oreZbor, plecarePentruAterizare } from './ore';
import { rezervareNoua } from './importa';
import { parseMesaje } from './parser';

const setari = { oreInainteZbor: 2, drumDusOre: 3, diferentaFusOre: 1 };

describe('oreSugerate', () => {
  it('fără fus (destinație în România): zbor 15:10 → 10:00', () => {
    const r = [rezervareNoua('c', { directie: 'dus', ora: '15:10', zbor: 'W6 2289' })];
    expect(oreSugerate(r, setari, 'Arad').plecare).toBe('10:00');
  });
  it('Budapesta: ora zborului e cu o oră în urmă, plecarea se mută cu o oră', () => {
    const r = [rezervareNoua('c', { directie: 'dus', ora: '15:10', zbor: 'W6 2289' })];
    expect(oreSugerate(r, setari, 'Budapesta').plecare).toBe('11:00');
  });
  it('folosește cel mai devreme zbor', () => {
    const r = [
      rezervareNoua('c', { directie: 'dus', ora: '18:00', orasZbor: 'STR' }),
      rezervareNoua('c', { directie: 'dus', ora: '14:40', orasZbor: 'STR' }),
    ];
    expect(oreSugerate(r, setari, 'Arad').plecare).toBe('09:30');
  });
  it('ora de la dus e mereu decolare, chiar fără cod de zbor', () => {
    expect(oreSugerate([rezervareNoua('c', { directie: 'dus', ora: '12:00' })], setari).plecare).toBeDefined();
  });
  it('ora de la retur nu e decolare: nu propune plecarea', () => {
    expect(oreSugerate([rezervareNoua('c', { directie: 'retur', ora: '12:00' })], setari).plecare).toBeUndefined();
  });
  it('returul: cea mai târzie preluare', () => {
    const r = [
      rezervareNoua('c', { directie: 'retur', ora: '16:40' }),
      rezervareNoua('c', { directie: 'retur', ora: '17:15' }),
    ];
    expect(oreSugerate(r, setari).retur).toBe('17:15');
  });
  it('nu trece înainte de miezul nopții', () => {
    const r = [rezervareNoua('c', { directie: 'dus', ora: '04:00', zbor: 'FR1' })];
    expect(oreSugerate(r, setari, 'Arad').plecare).toBe('00:00');
  });
});

describe('plecarea pentru o cursă doar cu retur', () => {
  const setari2 = { drumDusOre: 3, diferentaFusOre: 1 };
  const retur = (ora: string) => rezervareNoua('c', { directie: 'retur', ora });
  it('ajungi când aterizează ultimul zbor (Budapesta, cu fus)', () => {
    // 17:20 la Budapesta = 18:20 în România; −3 h de drum = 15:20, rotunjit în jos la 15:00.
    expect(plecarePentruAterizare([retur('14:10'), retur('17:20')], setari2, 'Budapesta')).toEqual({ ora: '15:00', aterizare: '17:20', ziPrecedenta: false });
  });
  it('fără fus pentru o destinație din România', () => {
    expect(plecarePentruAterizare([retur('17:20')], setari2, 'Arad')?.ora).toBe('14:00');
  });
  it('aterizare dimineața devreme: plecarea cade în ziua dinainte', () => {
    expect(plecarePentruAterizare([retur('01:10')], setari2, 'Budapesta')).toEqual({ ora: '23:00', aterizare: '01:10', ziPrecedenta: true });
  });
  it('cu dus în cursă sau fără ore, nu propune nimic', () => {
    expect(plecarePentruAterizare([retur('17:20'), rezervareNoua('c', { directie: 'dus', ora: '12:00' })], setari2, 'Budapesta')).toBeUndefined();
    expect(plecarePentruAterizare([rezervareNoua('c', { directie: 'retur' })], setari2, 'Budapesta')).toBeUndefined();
    expect(plecarePentruAterizare([], setari2)).toBeUndefined();
  });
  it('dintr-un mesaj de retur lipit, fără dus', () => {
    const r = parseMesaje(['retur maine \t16-11-26\t', '10:30 FR0000 ', 'ION EXEMPLU\t+39 340 000 0099\t', 'Budapesta – Timisoara', 'achita 40 euro'].join('\n'));
    expect(r.rezervari.every((x) => x.directie === 'retur')).toBe(true);
    expect(plecarePentruAterizare(r.rezervari.map((x) => ({ directie: x.directie ?? 'dus', ora: x.ora })), setari2, r.destinatie ?? 'Budapesta')).toEqual({ ora: '08:30', aterizare: '10:30', ziPrecedenta: false });
  });
});

describe('dus la hotel sau la o adresă nu e zbor', () => {
  const dus = (extra: object) => rezervareNoua('c', { directie: 'dus', ora: '12:00', ...extra });
  it('recunoaște zborul și adresa', () => {
    expect(esteZbor(dus({ lasare: 'Aeroport Budapesta' }))).toBe(true);
    expect(esteZbor(dus({ lasare: undefined }))).toBe(true);
    expect(esteZbor(dus({ lasare: 'Budapesta', observatii: '2 Pax' }))).toBe(true);
    expect(esteZbor(dus({ lasare: 'Hotel Exemplu, Budapesta' }))).toBe(false);
    expect(esteZbor(dus({ lasare: 'Exemplu utca 12' }))).toBe(false);
    expect(esteZbor(dus({ lasare: 'Budapesta', observatii: 'Ar dori să ajungă la hotel la ora 12:00' }))).toBe(false);
    expect(esteZbor(dus({ lasare: 'Aeroport Budapesta', observatii: 'hotel după' }))).toBe(true);
    expect(esteZbor(rezervareNoua('c', { directie: 'retur', lasare: 'Hotel X' }))).toBe(true);
  });
  it('ora de la hotel nu are orele dinainte de zbor', () => {
    // zbor 14:20 și hotel la 12:00: hotelul cere plecarea ca la un zbor de 14:00 (12:00 + 2 h), deci zborul de 14:00 e cel mai devreme
    expect(oreZbor([dus({ lasare: 'Aeroport Budapesta', ora: '14:20' }), dus({ lasare: 'Hotel Exemplu' })], 2)).toEqual([14 * 60 + 20, 14 * 60]);
  });
});
