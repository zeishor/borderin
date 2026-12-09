import { describe, expect, it } from 'vitest';
import { acoperire, datorii, deIncasat, estePlatit, fractieRamasa, incasariDin, incasat, peRevolut, restOptiuni } from './format';
import type { Plata, Rezervare } from './types';

const rez = (plata: Rezervare['plata']) => ({ plata }) as Rezervare;

describe('restanțe în totaluri', () => {
  it('de încasat = preț + restanță; încasezi doar prețul → rămâne restanța', () => {
    const r = rez({ stare: 'de_incasat', moneda: 'EUR', suma: 40, incasat: { suma: 40, moneda: 'EUR' }, extra: [{ suma: 50, moneda: 'EUR' }] });
    expect(deIncasat([r]).EUR).toBe(50);
    expect(incasat([r]).EUR).toBe(40);
  });
  it('restanța încasată intră în încasat; o rezervare achitată cu restanță arată doar restanța', () => {
    const r = rez({ stare: 'achitat', moneda: 'EUR', extra: [{ suma: 50, moneda: 'EUR', incasat: { suma: 50, moneda: 'EUR' } }] });
    expect(incasat([r]).EUR).toBe(50);
    expect(deIncasat([r]).EUR).toBe(0);
    const f = rez({ stare: 'achitat', moneda: 'EUR', extra: [{ suma: 50, moneda: 'EUR' }] });
    expect(deIncasat([f]).EUR).toBe(50);
  });
});

describe('plată pe Revolut', () => {
  it('nu mai e de încasat și nu intră în banii șoferului', () => {
    const r = rez({
      stare: 'de_incasat',
      moneda: 'EUR',
      suma: 40,
      incasat: { suma: 40, moneda: 'EUR', revolut: true, dovada: 'data:image/jpeg;base64,xx' },
      extra: [{ suma: 50, moneda: 'EUR', incasat: { suma: 50, moneda: 'EUR' } }],
    });
    expect(deIncasat([r]).EUR).toBe(0);
    expect(incasat([r]).EUR).toBe(50);
    expect(peRevolut([r]).EUR).toBe(40);
  });
});


describe('plăți împărțite și parțiale', () => {
  const plata = (patch: Partial<Plata> = {}): Plata => ({ stare: 'de_incasat', suma: 40, moneda: 'EUR', notaPret: '40 euro / 220 lei', ...patch });
  const rez = (p: Plata) => ({ plata: p }) as unknown as Rezervare;

  it('a plătit 200 din 220 lei: acoperă 91%, rămân 20 lei (sau 3,64 €)', () => {
    const a = acoperire(plata(), { suma: 200, moneda: 'RON' }, 5.5, {});
    expect(a).toBeCloseTo(200 / 220, 6);
    const p = plata({ incasari: [{ suma: 200, moneda: 'RON', acopera: a }] });
    expect(restOptiuni(p, 5.5)).toEqual([{ suma: 3.64, moneda: 'EUR' }, { suma: 20, moneda: 'RON' }]);
    expect(estePlatit(p)).toBe(false);
    // la decont: 200 lei în mână, 3,64 € de încasat
    expect(incasat([rez(p)]).RON).toBe(200);
    expect(deIncasat([rez(p)]).EUR).toBe(3.64);
  });
  it('rămâne datorie: nu mai e de încasat de șofer, dar se vede ca datorie', () => {
    const p = plata({ incasari: [{ suma: 200, moneda: 'RON', acopera: 200 / 220 }], datorie: { suma: 20, moneda: 'RON' } });
    expect(estePlatit(p)).toBe(true);
    expect(deIncasat([rez(p)]).EUR).toBe(0);
    expect(datorii([rez(p)]).RON).toBe(20);
  });
  it('doi pasageri: unul cash în lei, unul pe Revolut în euro', () => {
    const p = plata({
      suma: 80,
      incasari: [
        { suma: 220, moneda: 'RON', acopera: 0.5 },
        { suma: 40, moneda: 'EUR', revolut: true, dovada: 'x', acopera: 0.5 },
      ],
    });
    expect(estePlatit(p)).toBe(true);
    expect(fractieRamasa(p)).toBe(0);
    expect(incasat([rez(p)]).RON).toBe(220);
    expect(peRevolut([rez(p)]).EUR).toBe(40);
    expect(deIncasat([rez(p)]).EUR).toBe(0);
  });
  it('formatul vechi (o singură plată fără „acopera") înseamnă tot prețul', () => {
    const p = plata({ incasat: { suma: 40, moneda: 'EUR' } });
    expect(incasariDin(p)).toHaveLength(1);
    expect(estePlatit(p)).toBe(true);
    expect(deIncasat([rez(p)]).EUR).toBe(0);
  });
  it('monedă fără variantă de preț: după curs, sau necunoscut', () => {
    expect(acoperire(plata(), { suma: 20, moneda: 'GBP' }, 5.5, { GBP: 6, EUR: 5 })).toBeCloseTo(120 / 200, 6);
    expect(acoperire(plata(), { suma: 20, moneda: 'GBP' }, 5.5, {})).toBeUndefined();
    expect(acoperire({ stare: 'de_incasat', moneda: 'EUR' }, { suma: 20, moneda: 'EUR' }, 5.5, {})).toBeUndefined();
  });
  it('plata anulată: nu mai e de încasat, iar ce s-a încasat rămâne', () => {
    const p = plata({ anulata: { motiv: 'nu_datoreaza' } });
    expect(estePlatit(p)).toBe(true);
    expect(deIncasat([rez(p)]).EUR).toBe(0);
    const partial = plata({ incasari: [{ suma: 200, moneda: 'RON', acopera: 0.91 }], anulata: { motiv: 'platit_altfel' } });
    expect(deIncasat([rez(partial)]).EUR).toBe(0);
    expect(incasat([rez(partial)]).RON).toBe(200);
  });
  it('resturile mici din diferențe de curs nu rămân de încasat', () => {
    const p = { stare: 'de_incasat' as const, suma: 17, moneda: 'GBP' as const, incasari: [{ suma: 100, moneda: 'RON' as const, acopera: 0.995 }] };
    expect(estePlatit(p)).toBe(true);
    expect(deIncasat([rez(p)]).GBP).toBe(0);
    expect(estePlatit({ ...p, incasari: [{ suma: 100, moneda: 'RON' as const, acopera: 0.9 }] })).toBe(false);
  });
});
