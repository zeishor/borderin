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
