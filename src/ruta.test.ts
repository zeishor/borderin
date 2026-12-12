import { describe, expect, it } from 'vitest';
import { rezervareNoua } from './importa';
import type { Loc } from './localitati';
import {
  AEROPORT, GRANITA, START, calculeazaOrar, cheiePereche, interogare, localitateDin, curata, coordonateDin, opririDinRezervari, centruLocalitate, oraDin, ordineOptima, interogari, stradaSiNumar,
} from './ruta';
import { alegeRezultat } from './ors';
import type { PlanPreluare } from './types';

const loc = (nume: string): Loc => ({ nume, ascii: nume, judet: '', lat: 45, lon: 21, pop: 1 });
const baza = [loc('Timisoara'), loc('Arad'), loc('Ghiroda')];

describe('opriri', () => {
  it('desparte grupele și adună pasagerii de la aceeași adresă', () => {
    const o = opririDinRezervari([
      rezervareNoua('c', { nume: 'Ana', pasageri: 3, preluare: 'Timisoara, str. Unu 1 (2 pax) + Timisoara, str. Doi 2 (colt) (1 pax)' }),
      rezervareNoua('c', { nume: 'Ion', pasageri: 1, preluare: 'Timisoara, str. Unu 1' }),
      rezervareNoua('c', { directie: 'retur', preluare: 'Aeroport Budapesta' }),
    ]);
    expect(o.map((x) => [x.adresa, x.pasageri, x.nume])).toEqual([
      ['Timisoara, str. Unu 1', 3, ['Ana', 'Ion']],
      ['Timisoara, str. Doi 2 (colt)', 1, ['Ana']],
    ]);
  });
  it('localitatea adresei', () => {
    expect(localitateDin('Arad, Piața Test, blocul A1', baza)).toBe('Arad');
    expect(localitateDin('Pecica str. 505 nr 6', baza)).toBe('Pecica');
    expect(localitateDin('Str. Exemplu 4, Ghiroda', baza)).toBe('Ghiroda');
    expect(localitateDin('str. Exemplu 4', baza)).toBe('Timisoara');
  });
  it('strada și numărul, fără „nr.", scară sau observații', () => {
    const s = (a: string, l = 'Timisoara') => stradaSiNumar(a, l);
    expect(s('Timisoara, Str. Exemplu Unu nr. 26')).toEqual({ strada: 'Strada Exemplu Unu', numar: '26' });
    expect(s('Timisoara, Str. Exemplu, nr. 7, Sc. B')).toEqual({ strada: 'Strada Exemplu', numar: '7' });
    expect(s('Timisoara, str. Test 37 (colt cu magazinul)')).toEqual({ strada: 'Strada Test', numar: '37' });
    expect(s('Pecica str. 505 nr 6', 'Pecica')).toEqual({ strada: 'Strada 505', numar: '6' });
    expect(s('Arad, Calea Exemplu 5', 'Arad')).toEqual({ strada: 'Calea Exemplu', numar: '5' });
    expect(s('Timisoara, Grigore Exemplu 172, bl. A3, ap. 12')).toEqual({ strada: 'Strada Grigore Exemplu', numar: '172' });
    expect(s('Ghiroda, str Exemplu nr 1', 'Ghiroda')).toEqual({ strada: 'Strada Exemplu', numar: '1' });
  });
  it('variantele de căutare', () => {
    expect(interogari('Timisoara, Str. Exemplu nr. 7, Sc. B', 'Timisoara')).toEqual([
      'Strada Exemplu 7, Timisoara',
      'Exemplu 7, Timisoara',
      'Strada Exemplu, Timisoara',
      'Str. Exemplu nr. 7, Sc. B, Timisoara',
    ]);
  });
  it('localitate urmată de număr', () => {
    expect(localitateDin('Ghiroda 56, statia 369', baza)).toBe('Ghiroda');
    expect(interogari('Ghiroda 56, statia 369', 'Ghiroda')).toEqual(['Ghiroda 56']);
  });
  it('alege strada cerută, nu centrul orașului sau altă stradă', () => {
    const f = (layer: string, label: string) => ({ geometry: { coordinates: [21, 45] }, properties: { layer, label, locality: 'Timişoara' } });
    const oras = f('locality', 'Timişoara, Romania');
    expect(alegeRezultat([oras, f('street', 'Strada Altceva, Timişoara')], 'Timisoara', 'Strada Exemplu')?.precis).toBe(false);
    expect(
      alegeRezultat([oras, f('street', 'Strada Exemplu, Timişoara'), f('address', 'Strada Exemplu 7, Timişoara')], 'Timisoara', 'Strada Exemplu'),
    ).toMatchObject({ precis: true, eticheta: 'Strada Exemplu 7, Timişoara' });
  });
  it('o stradă cu numele satului, în alt oraș, nu e satul', () => {
    const f = { geometry: { coordinates: [26.1, 44.4] }, properties: { layer: 'address', label: 'Strada Bucovăț 56, Bucureşti', name: 'Strada Bucovăț 56', locality: 'Bucureşti' } };
    expect(alegeRezultat([f], 'Bucovat', '')).toBeUndefined();
  });
  it('dintre localitățile omonime o ia pe cea de lângă Timișoara', () => {
    const departe = { ...loc('Bucovat'), lat: 44.3, lon: 23.7, pop: 5000 };
    const aproape = { ...loc('Bucovat'), lat: 45.76, lon: 21.38 };
    expect(centruLocalitate('Bucovat', [departe, aproape])).toBe(aproape);
  });
  it('textul de căutat: strada întâi, fără paranteze', () => {
    expect(interogare('Ghiroda, str Exemplu 1 (lângă magazin)')).toBe('str Exemplu 1, Ghiroda');
    expect(interogare('Pecica str. 505 nr 6')).toBe('Pecica str. 505 nr 6');
  });
});

describe('ordine și orar', () => {
  it('alege ordinea cea mai scurtă până la graniță', () => {
    const x: Record<string, number> = { [START]: 0, a: 1, b: 2, c: 3, [GRANITA]: 4 };
    expect(ordineOptima(['c', 'a', 'b'], (p, q) => Math.abs(x[p] - x[q]))).toEqual(['a', 'b', 'c']);
  });
  it('la multe opriri păstrează toate și le ordonează', () => {
    const chei = ['9', '2', '7', '4', '1', '8', '3', '6', '5'];
    const x = (k: string) => (k === START ? 0 : k === GRANITA ? 10 : Number(k));
    expect(ordineOptima(chei, (p, q) => Math.abs(x(p) - x(q)))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });
  it('calculează înapoi de la ieșirea din țară', () => {
    const plan: PlanPreluare = {
      opriri: ['a', 'b'].map((cheie) => ({ cheie, adresa: cheie, nume: [], pasageri: 1 })),
      durate: {
        [cheiePereche(START, 'a')]: 15,
        [cheiePereche('a', 'b')]: 60,
        [cheiePereche('b', GRANITA)]: 40,
        [cheiePereche(GRANITA, AEROPORT)]: 150,
      },
      corectii: { [cheiePereche('b', GRANITA)]: 30 },
      estimat: false,
    };
    const o = calculeazaOrar(plan, 6 * 60 + 30, 5, 20);
    expect(oraDin(o.granita)).toBe('06:10');
    expect(o.opriri.map((s) => oraDin(s.ora))).toEqual(['04:30', '05:35']);
    expect(oraDin(o.plecare)).toBe('04:15');
    expect(oraDin(o.aeroport)).toBe('09:00');
  });
  it('trece peste miezul nopții', () => {
    expect(oraDin(-30)).toBe('23:30 (ziua dinainte)');
  });
});

import { ordiniAlternative } from './ruta';
import type { PlanPreluare as PlanP } from './types';

describe('ordini alternative', () => {
  const p = (durate: Record<string, number>, ordine: string[]) =>
    ({ opriri: ordine.map((cheie) => ({ cheie })), durate, corectii: {} }) as unknown as PlanP;
  // acasă la periferie (P), centrul (C), ieșirea spre Arad prin periferie
  const d = { 'start>p': 8, 'start>c': 12, 'p>c': 15, 'c>p': 14, 'p>granita': 55, 'c>granita': 70 };
  it('sortează ordinile după timpul total și o păstrează pe cea curentă', () => {
    const r = ordiniAlternative(p(d, ['p', 'c']));
    expect(r.map((x) => [x.ordine.join(''), x.total])).toEqual([['cp', 12 + 14 + 55], ['pc', 8 + 15 + 70]]);
  });
  it('fără sau cu prea multe opriri nu propune nimic', () => {
    expect(ordiniAlternative(p({}, ['a']))).toEqual([]);
    expect(ordiniAlternative(p({}, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']))).toEqual([]);
  });
  describe('adrese copiate din Google Maps', () => {
    it('curăță codul poștal, țara, județul și părțile repetate', () => {
      expect(curata('Strada Exemplu 12, 300001 Timișoara, Timiș, România')).toBe('Strada Exemplu 12, Timișoara, Timiș');
      expect(curata('Calea Test 5, Arad 310001, Arad, Romania')).toBe('Calea Test 5, Arad');
      expect(curata('Strada Exemplu 3, Ghiroda, Județul Timiș, România')).toBe('Strada Exemplu 3, Ghiroda');
      expect(curata('8FVC9G8F+6X Timișoara, România')).toBe('Timișoara');
    });
    it('găsește localitatea chiar cu cod poștal în față', () => {
      expect(localitateDin('Strada Exemplu 12, 310001 Arad, Arad, România', baza)).toBe('Arad');
      expect(localitateDin('Strada Exemplu 4, 307200 Ghiroda, Timiș, România', baza)).toBe('Ghiroda');
    });
    it('strada și numărul, cu interval de numere și abrevieri', () => {
      expect(stradaSiNumar('Strada Exemplu 12-14, 300001 Timișoara, România', 'Timisoara')).toEqual({ strada: 'Strada Exemplu', numar: '12' });
      expect(stradaSiNumar('Al. Test 7, Arad', 'Arad')).toEqual({ strada: 'Aleea Test', numar: '7' });
      expect(stradaSiNumar('Șos. Exemplu 3, Timișoara', 'Timisoara')).toEqual({ strada: 'Șoseaua Exemplu', numar: '3' });
    });
    it('variantele de căutare pornesc din adresa curățată, fără cod poștal și țară', () => {
      const v = interogari('Strada Exemplu 12, 310001 Arad, Arad, România', 'Arad');
      expect(v[0]).toBe('Strada Exemplu 12, Arad');
      expect(v.join(' ')).not.toMatch(/310001|România/);
      // O adresă cu prefix neobișnuit are ca ultimă încercare adresa curățată, așa cum e scrisă.
      expect(interogari('Timisoara, Str. Exemplu nr. 7, Sc. B', 'Timisoara').at(-1)).toBe('Str. Exemplu nr. 7, Sc. B, Timisoara');
    });
    it('coordonate și linkuri Google Maps în loc de adresă', () => {
      expect(coordonateDin('45.7537, 21.2257')).toEqual({ lat: 45.7537, lon: 21.2257 });
      expect(coordonateDin('45.7537,21.2257')).toEqual({ lat: 45.7537, lon: 21.2257 });
      expect(coordonateDin('https://www.google.com/maps/place/Exemplu/@45.7537,21.2257,17z/data=!3m1')).toEqual({ lat: 45.7537, lon: 21.2257 });
      expect(coordonateDin('https://maps.google.com/?q=45.7537,21.2257')).toEqual({ lat: 45.7537, lon: 21.2257 });
      expect(coordonateDin('data=!3d45.7537!4d21.2257')).toEqual({ lat: 45.7537, lon: 21.2257 });
      const dms = coordonateDin('45°45\'13.3"N 21°13\'32.5"E')!;
      expect(dms.lat).toBeCloseTo(45.7537, 3);
      expect(dms.lon).toBeCloseTo(21.2257, 3);
    });
    it('un număr de casă sau o adresă obișnuită nu sunt coordonate', () => {
      expect(coordonateDin('Strada Exemplu 12, Timișoara')).toBeUndefined();
      expect(coordonateDin('12.5, 3.2')).toBeUndefined();
      expect(coordonateDin('10.123456, 21.2')).toBeUndefined();
    });
    it('adresă de sat cu drum județean, cum o scrie Google', () => {
      const a = 'Mosnita Noua nr.470 (DJ 592), jud. Timis, DJ592 470, 307285 Moșnița Nouă';
      expect(localitateDin(a, baza.concat(loc('Mosnita Noua')))).toBe('Mosnita Noua');
      expect(stradaSiNumar(a, 'Mosnita Noua')).toEqual({ strada: 'DJ592', numar: '470' });
      expect(interogari(a, 'Mosnita Noua')[0]).toBe('DJ592 470, Mosnita Noua');
    });
  });

  describe('locuri, nu străzi', () => {
    const lista = [loc('Timisoara'), loc('Arad'), loc('Mosnita Noua'), { ...loc('Podgoria'), lat: 46.9, lon: 23.5 }];
    it('numele lipit de localitate', () => {
      expect(localitateDin('MOTELUTU-MOSNITA NOUA', lista)).toBe('MOSNITA NOUA');
      expect(stradaSiNumar('MOTELUTU-MOSNITA NOUA', 'MOSNITA NOUA')).toEqual({ strada: 'Strada MOTELUTU' });
      expect(localitateDin('Podgoria Petrom Arad', lista)).toBe('Arad');
      expect(stradaSiNumar('Podgoria Petrom Arad', 'Arad')).toEqual({ strada: 'Strada Podgoria Petrom' });
    });
    it('părți separate prin virgulă: localitatea apropiată de Timișoara, restul e numele locului', () => {
      expect(localitateDin('Petrom, Podgoria, Arad', lista)).toBe('Arad');
      expect(stradaSiNumar('Petrom, Podgoria, Arad', 'Arad')).toEqual({ strada: 'Strada Petrom Podgoria' });
    });
    it('adresele obișnuite rămân la fel', () => {
      expect(localitateDin('Arad, Piața Test, blocul A1', lista)).toBe('Arad');
      expect(stradaSiNumar('Arad, Calea Exemplu 5', 'Arad')).toEqual({ strada: 'Calea Exemplu', numar: '5' });
    });
  });

  describe('Plus Code din Google Maps', () => {
    it('cod complet: centrul zonei', () => {
      const p = coordonateDin('8GQ3Q63G+F7')!;
      expect(p.lat).toBeCloseTo(45.7537, 3);
      expect(p.lon).toBeCloseTo(21.2257, 3);
      const q = coordonateDin('Mosnita Noua nr.470, 8GQ3P88G+R2 Moșnița Nouă')!;
      expect(q.lat).toBeCloseTo(45.7171, 3);
      expect(q.lon).toBeCloseTo(21.325, 3);
    });
    it('cod scurt, cu localitatea ca referință', () => {
      const referinta = { lat: 45.717, lon: 21.325 };
      const p = coordonateDin('P88G+R2 Moșnița Nouă', referinta)!;
      expect(p.lat).toBeCloseTo(45.7171, 3);
      expect(p.lon).toBeCloseTo(21.325, 3);
      expect(coordonateDin('P88G+R2 Moșnița Nouă')).toBeUndefined();
    });
    it('un text obișnuit nu e Plus Code', () => {
      expect(coordonateDin('Strada Exemplu 12, Arad')).toBeUndefined();
      expect(coordonateDin('DJ592 470, Moșnița Nouă')).toBeUndefined();
    });
  });
});
