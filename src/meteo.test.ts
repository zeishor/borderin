import { describe, expect, it } from 'vitest';
import { conditiiLa, evalueaza, type Conditii } from './meteo';

const bun: Conditii = { temp: 12, umiditate: 60, precip: 0, zapada: 0, cod: 1, vizibilitate: 20000, rafale: 15 };
const cu = (patch: Partial<Conditii>): Conditii => ({ ...bun, ...patch });

describe('cât încetinește vremea drumul', () => {
  it('vreme bună: nimic', () => expect(evalueaza(bun)).toEqual({ factor: 0, motiv: '' }));
  it('frig cu burniță → polei probabil', () => {
    const e = evalueaza(cu({ temp: 0, cod: 51, precip: 0.2, umiditate: 95 }));
    expect(e.factor).toBe(0.3);
    expect(e.motiv).toContain('polei probabil');
  });
  it('frig cu ceață → polei și ceață: se ia cel mai rău, nu suma', () => {
    const e = evalueaza(cu({ temp: -1, cod: 45, vizibilitate: 150, umiditate: 98 }));
    expect(e.factor).toBe(0.35);
    expect(e.motiv).toMatch(/ceață/);
    expect(e.motiv).toMatch(/polei probabil/);
  });
  it('ploaie sau burniță înghețată: cel mai mult', () => expect(evalueaza(cu({ temp: -2, cod: 66, precip: 1 })).factor).toBe(0.4));
  it('ceață pe vreme caldă: după vizibilitate', () => {
    expect(evalueaza(cu({ cod: 45, vizibilitate: 800 })).factor).toBe(0.15);
    expect(evalueaza(cu({ cod: 45, vizibilitate: 300 })).factor).toBe(0.25);
  });
  it('ninsoare, ploaie, vânt', () => {
    expect(evalueaza(cu({ temp: 3, zapada: 1, cod: 73 })).factor).toBe(0.2);
    expect(evalueaza(cu({ precip: 6, cod: 65 })).factor).toBe(0.12);
    expect(evalueaza(cu({ rafale: 85 })).factor).toBe(0.12);
  });
  it('frig și umezeală, dar fără precipitații: doar polei posibil', () => {
    const e = evalueaza(cu({ temp: -2, umiditate: 94, cod: 3 }));
    expect(e.factor).toBe(0.15);
    expect(e.motiv).toContain('polei posibil');
  });
  it('frig uscat și senin: fără polei', () => expect(evalueaza(cu({ temp: -5, umiditate: 60 })).factor).toBe(0));
  it('prudența scalează efectul, plafonat la 50%', () => {
    const c = cu({ temp: 0, cod: 51, precip: 0.2 });
    expect(evalueaza(c, 0.5).factor).toBe(0.15);
    expect(evalueaza(cu({ temp: -2, cod: 66 }), 1.5).factor).toBe(0.5);
  });
});

describe('condițiile la un moment dat', () => {
  it('găsește ora din prognoză după ora locală', () => {
    const p = new Map([['2026-12-08T08', bun]]);
    expect(conditiiLa(p, new Date(2026, 11, 8, 8, 40).getTime())).toBe(bun);
    expect(conditiiLa(p, new Date(2026, 11, 8, 9, 0).getTime())).toBeUndefined();
    expect(conditiiLa(undefined, 0)).toBeUndefined();
  });
});
