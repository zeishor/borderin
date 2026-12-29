import { describe, expect, it } from 'vitest';
import { aeroporturi, distantaKm, DURATA_IMPLICITA_MIN, durataZborMin, gasesteAeroport, gasesteAeroporturi, momentVerificare } from './aeroporturi';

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

  it('numele românești și aeroporturile alternative ale orașului', async () => {
    const l = await aeroporturi();
    const coduri = (t: string) => gasesteAeroporturi(l, t).map((a) => a.iata);
    expect(coduri('Ryanair, Atena')).toContain('ATH');
    expect(coduri('Atena (Wizz)')).toContain('ATH');
    expect(coduri('Roma')).toEqual(expect.arrayContaining(['FCO', 'CIA']));
    expect(coduri('Roma')).not.toContain('RMA'); // Roma din Australia
    expect(coduri('Londra')).toEqual(expect.arrayContaining(['LHR', 'LGW', 'STN', 'LTN']));
    expect(coduri('Londra')).not.toContain('YXU'); // London din Canada
    expect(coduri('Frankfurt')).toEqual(expect.arrayContaining(['FRA', 'HHN']));
    expect(coduri('Milano')).toEqual(expect.arrayContaining(['MXP', 'LIN']));
    expect(coduri('Napoli')).toContain('NAP');
    expect(coduri('Napoli')).not.toContain('APF');
    expect(coduri('Paris')).toEqual(expect.arrayContaining(['CDG', 'ORY']));
    expect(coduri('Viena')).toContain('VIE');
    expect(coduri('Barcelona')).toContain('BCN');
    expect(coduri('Barcelona')).not.toContain('BLA');
    expect(coduri('Palma de Mallorca')).toEqual(['PMI']);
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
