import { describe, expect, it } from 'vitest';
import { extraCursa, oreCursa } from './extra';

const setari = { drumInapoiOre: 4.5, extraDupaOre: 15, extraRon: 50 };

describe('cursă extra', () => {
  it('durata = de la plecare la retur plus drumul înapoi, peste miezul nopții inclusiv', () => {
    expect(oreCursa({ plecare: '03:00', retur: '16:00' }, setari)).toBe(17.5);
    expect(oreCursa({ plecare: '21:00', retur: '01:00' }, setari)).toBe(8.5);
    expect(oreCursa({ plecare: '03:00' }, setari)).toBeUndefined();
  });
  it('peste prag se adaugă suma extra, la prag sau sub el nu', () => {
    expect(extraCursa({ plecare: '03:00', retur: '16:00' }, setari)).toBe(50);
    expect(extraCursa({ plecare: '07:30', retur: '16:45' }, setari)).toBe(0);
    expect(extraCursa({ plecare: '03:00', retur: '13:30' }, setari)).toBe(0); // exact 15 ore
  });
  it('fără sumă sau fără prag setat nu se adaugă nimic; fără ore cunoscute nici', () => {
    expect(extraCursa({ plecare: '03:00', retur: '16:00' }, { ...setari, extraRon: 0 })).toBe(0);
    expect(extraCursa({ plecare: '03:00', retur: '16:00' }, { ...setari, extraDupaOre: 0 })).toBe(0);
    expect(extraCursa({}, setari)).toBe(0);
  });
});
