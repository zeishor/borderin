import { describe, expect, it } from 'vitest';
import { cardurilePreluare, ordinePreluare, starePreluare } from './preluare';
import type { Orar } from './ruta';
import type { PlanPreluare, Rezervare } from './types';

const plan = { opriri: [{ cheie: 'a 1 arad' }, { cheie: 'b 2 arad' }, { cheie: 'c 3 arad' }] } as unknown as PlanPreluare;
const rez = (id: string, preluare: string, patch: Partial<Rezervare> = {}) => ({ id, directie: 'dus', preluare, ...patch }) as Rezervare;
const orar = { opriri: [{ cheie: 'a 1 arad', ora: 480 }, { cheie: 'b 2 arad', ora: 500 }, { cheie: 'c 3 arad', ora: 520 }] } as Orar;

describe('starea cardului', () => {
  it('preluat e mereu verde', () => expect(starePreluare(true, 400, 900, true)).toBe('preluat'));
  it('înainte de oră sau în altă zi rămâne albastru', () => {
    expect(starePreluare(false, 480, 479, true)).toBe('urmeaza');
    expect(starePreluare(false, 480, 900, false)).toBe('urmeaza');
    expect(starePreluare(false, undefined, 900, true)).toBe('urmeaza');
  });
  it('galben, portocaliu, roșu pe măsură ce întârzie', () => {
    expect(starePreluare(false, 480, 480, true)).toBe('urmeaza');
    expect(starePreluare(false, 480, 481, true)).toBe('intarziat');
    expect(starePreluare(false, 480, 490, true)).toBe('foarte-intarziat');
    expect(starePreluare(false, 480, 500, true)).toBe('critic');
  });
});

describe('ordinea de preluare', () => {
  it('numărul vine din ordinea opririlor din plan', () => {
    expect(ordinePreluare(plan, rez('x', 'B 2, Arad'))?.nr).toBe(2);
    expect(ordinePreluare(plan, rez('x', 'C 3, Arad (Ana)'))?.nr).toBe(3);
  });
  it('mai multe adrese: prima oprire; fără plan, retur sau adresă necunoscută: nimic', () => {
    expect(ordinePreluare(plan, rez('x', 'C 3, Arad + A 1, Arad'))?.nr).toBe(1);
    expect(ordinePreluare(undefined, rez('x', 'A 1, Arad'))).toBeUndefined();
    expect(ordinePreluare(plan, rez('x', 'A 1, Arad', { directie: 'retur' }))).toBeUndefined();
    expect(ordinePreluare(plan, rez('x', 'Altundeva 9'))).toBeUndefined();
  });
  it('doar următorul nepreluat pâlpâie; ora planificată vine din orar', () => {
    const l = [rez('1', 'A 1, Arad', { preluat: 5 }), rez('2', 'B 2, Arad'), rez('3', 'C 3, Arad')];
    const c = cardurilePreluare(plan, orar, l, 505, true);
    expect(c.get('1')).toMatchObject({ nr: 1, stare: 'preluat', urmator: false });
    expect(c.get('2')).toMatchObject({ nr: 2, ora: 500, stare: 'intarziat', urmator: true });
    expect(c.get('3')).toMatchObject({ nr: 3, ora: 520, stare: 'urmeaza', urmator: false });
  });
});

import { opririRamase } from './preluare';
import { DESTINATIE_FINALA, linkCircuit } from './ruta';

describe('circuitul de navigație', () => {
  const opr = (cheie: string, adresa: string, punct?: { lat: number; lon: number }, aprox = false) => ({ cheie, adresa, nume: [], pasageri: 1, punct, aprox });
  const p = { opriri: [opr('a 1 arad', 'A 1, Arad'), opr('b 2 arad', 'B 2, Arad'), opr('c 3 arad', 'C 3, Arad')] } as unknown as PlanPreluare;

  it('opririle rămase sar peste cele cu toți pasagerii preluați', () => {
    const l = [rez('1', 'A 1, Arad', { preluat: 5 }), rez('2', 'B 2, Arad'), rez('3', 'C 3, Arad', { preluat: 7 })];
    expect(opririRamase(p, l).map((o) => o.cheie)).toEqual(['b 2 arad']);
    // două rezervări la aceeași adresă: oprirea rămâne până le preiei pe amândouă
    expect(opririRamase(p, [rez('1', 'A 1, Arad', { preluat: 5 }), rez('9', 'A 1, Arad')]).map((o) => o.cheie)).toContain('a 1 arad');
  });
  it('Google Maps: toate opririle în ordine până la aeroport, coordonate când poziția e sigură', () => {
    const { href, taiate } = linkCircuit([opr('a', 'A 1, Arad', { lat: 46.1, lon: 21.3 }), opr('b', 'B 2, Arad', { lat: 46, lon: 21 }, true)], 'google');
    expect(href).toContain(`destination=${encodeURIComponent(DESTINATIE_FINALA)}`);
    expect(href).toContain(`waypoints=${encodeURIComponent('46.1,21.3')}%7C${encodeURIComponent('B 2, Arad')}`);
    expect(taiate).toBe(0);
  });
  it('Google Maps: peste 9 opriri, restul se taie și se spune câte', () => {
    const multe = Array.from({ length: 11 }, (_, i) => opr(`k${i}`, `Str ${i}, Arad`));
    expect(linkCircuit(multe, 'google').taiate).toBe(2);
  });
  it('Waze: doar prima oprire rămasă; fără opriri, aeroportul', () => {
    expect(linkCircuit([opr('a', 'A 1, Arad', { lat: 46.1, lon: 21.3 }), opr('b', 'B 2')], 'waze').href).toBe('https://waze.com/ul?ll=46.1,21.3&navigate=yes');
    expect(linkCircuit([], 'waze').href).toContain(encodeURIComponent(DESTINATIE_FINALA));
  });
});

import { circuitCalculat } from './navcircuit';
import { opririDinRezervari } from './ruta';
import { ordineLasare } from './preluare';
import type { PlanRetur } from './types';

describe('retur', () => {
  const retur = (id: string, lasare: string) => ({ id, directie: 'retur', nume: '', pasageri: 1, telefoane: [], preluare: 'Aeroport Budapesta', lasare }) as unknown as Rezervare;
  const planR = {
    opriri: [
      { cheie: 'b 2 arad', adresa: 'B 2, Arad', nume: [], pasageri: 1, punct: { lat: 46.1, lon: 21.3 }, aprox: false },
      { cheie: 'a 1 arad', adresa: 'A 1, Arad', nume: [], pasageri: 1, punct: { lat: 46, lon: 21 }, aprox: true },
    ],
  } as unknown as PlanRetur;

  it('opririle de retur sunt lăsările, fără aeroport, una pe adresă', () => {
    const l = [retur('1', 'A 1, Arad (Ana)'), retur('2', 'A 1, Arad'), retur('3', 'B 2, Arad'), retur('4', 'Aeroport Arad')];
    expect(opririDinRezervari(l, 'retur').map((o) => [o.cheie, o.pasageri])).toEqual([['a 1 arad', 2], ['b 2 arad', 1]]);
    expect(opririDinRezervari(l).length).toBe(0);
  });
  it('numărul de ordine vine din ordinea calculată', () => {
    expect(ordineLasare(planR, retur('1', 'A 1, Arad'))).toBe(2);
    expect(ordineLasare(planR, retur('1', 'B 2, Arad'))).toBe(1);
    expect(ordineLasare(undefined, retur('1', 'B 2, Arad'))).toBeUndefined();
  });
  it('circuitul: aeroportul, lăsările în ordinea planului (coordonate doar când poziția e sigură), apoi lăsările necuprinse', () => {
    const l = [retur('1', 'A 1, Arad'), retur('2', 'B 2, Arad'), retur('3', 'Aeroport Arad')];
    expect(circuitCalculat(l, planR)).toEqual(['Aeroport Budapesta', '46.1,21.3', 'A 1, Arad', 'Aeroport Arad']);
  });
});
