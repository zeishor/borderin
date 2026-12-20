import { describe, expect, it } from 'vitest';
import { aeroporturi, distantaKm, DURATA_IMPLICITA_MIN, durataZborMin, gasesteAeroport, momentVerificare } from './aeroporturi';

describe('aeroporturi', () => {
  it('găsește aeroportul după cod și după oraș', async () => {
    const l = await aeroporturi();
    expect(gasesteAeroport(l, 'STR')?.iata).toBe('STR');
    expect(gasesteAeroport(l, 'cagliari')?.iata).toBe('CAG');
    expect(gasesteAeroport(l, 'BRISTOL')?.iata).toBe('BRS');
    expect(gasesteAeroport(l, 'Timisoara')?.iata).toBe('TSR');
    expect(gasesteAeroport(l, 'xyzabc')).toBeUndefined();
    expect(gasesteAeroport(l, '')).toBeUndefined();
  });

  it('la mai multe aeroporturi în același oraș îl ia pe cel mai mare', async () => {
    const l = await aeroporturi();
    const a = gasesteAeroport(l, 'Londra') ?? gasesteAeroport(l, 'London');
    expect(a?.tara).toBe('GB');
  });

  it('distanța și durata sunt rezonabile', async () => {
    const l = await aeroporturi();
    const bud = gasesteAeroport(l, 'BUD')!;
    const cag = gasesteAeroport(l, 'CAG')!;
    const doh = gasesteAeroport(l, 'DOH')!;
    expect(Math.round(distantaKm(bud, cag))).toBeGreaterThan(1200);
    expect(Math.round(distantaKm(bud, cag))).toBeLessThan(1500);
    const dCag = durataZborMin(distantaKm(bud, cag));
    expect(dCag).toBeGreaterThanOrEqual(120);
    expect(dCag).toBeLessThanOrEqual(165);
    expect(durataZborMin(distantaKm(bud, doh))).toBeGreaterThan(300);
    expect(dCag % 15).toBe(0);
    expect(DURATA_IMPLICITA_MIN).toBe(150);
  });

  it('momentul verificării: jumătate de zbor, între 25 și 90 de minute înainte', () => {
    const t = Date.parse('2026-12-20T12:00:00Z');
    expect(t - momentVerificare(t, 60)).toBe(30 * 60_000);
    expect(t - momentVerificare(t, 150)).toBe(75 * 60_000);
    expect(t - momentVerificare(t, 400)).toBe(90 * 60_000);
    expect(t - momentVerificare(t, 20)).toBe(25 * 60_000);
  });
});
