import { describe, expect, it } from 'vitest';
import { linkNavigatie, locuri } from './nav';

describe('nav', () => {
  it('desparte opririle și scoate numele', () => {
    expect(locuri('Str. A 5, Arad (Ion) + Str. B 2, Lugoj (Ana)')).toEqual(['Str. A 5, Arad', 'Str. B 2, Lugoj']);
    expect(locuri(undefined)).toEqual([]);
  });
  it('poziție aleasă (coordonate): se navighează exact acolo', () => {
    expect(linkNavigatie('45.7537, 21.2257', 'google')).toBe('https://www.google.com/maps/dir/?api=1&destination=45.7537%2C21.2257');
    expect(linkNavigatie('45.7537, 21.2257', 'waze')).toBe('https://waze.com/ul?q=45.7537%2C21.2257&navigate=yes');
  });
  it('link Google și Waze', () => {
    expect(linkNavigatie('Str. A 5, Arad', 'google')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Str.%20A%205%2C%20Arad',
    );
    expect(linkNavigatie('Str. A 5', 'waze')).toBe('https://waze.com/ul?q=Str.%20A%205&navigate=yes');
  });
  it('aeroportul devine „<oraș> Airport”', () => {
    expect(linkNavigatie('Aeroport Budapesta', 'waze')).toContain('q=Budapesta%20Airport');
  });
});

import { circuitRetur, linkCircuitLocuri } from './nav';

describe('circuit retur', () => {
  it('întâi preluările, apoi lăsările, fără dubluri și fără numele din paranteză', () => {
    const r = [
      { preluare: 'Aeroport Budapesta', lasare: 'Str. A 1, Timișoara (Ana)' },
      { preluare: 'aeroport budapesta', lasare: 'Str. B 2, Timisoara + Str. A 1, Timișoara' },
    ];
    expect(circuitRetur(r)).toEqual(['Aeroport Budapesta', 'Str. A 1, Timișoara', 'Str. B 2, Timisoara']);
  });
  it('Google: ultimul loc e destinația; Waze: primul loc', () => {
    const l = ['Aeroport Budapesta', 'Str. A 1, Timișoara', 'Str. B 2, Timișoara'];
    const g = linkCircuitLocuri(l, 'google');
    expect(g.href).toContain(`destination=${encodeURIComponent('Str. B 2, Timișoara')}`);
    expect(g.href).toContain(`waypoints=${encodeURIComponent('Budapesta Airport')}%7C${encodeURIComponent('Str. A 1, Timișoara')}`);
    expect(linkCircuitLocuri(l, 'waze').href).toContain('waze.com');
    expect(linkCircuitLocuri([], 'google').href).toBeUndefined();
    expect(linkCircuitLocuri(['Aeroport Arad'], 'google').href).toContain('destination=Arad%20Airport');
  });
});
