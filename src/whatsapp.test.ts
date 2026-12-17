import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zilaListei } from './whatsapp';

describe('ziua listei', () => {
  it('lista trimisă azi (ora României) e pentru mâine', () => {
    expect(zilaListei('2026-12-17T12:28:00.000Z')).toBe('2026-12-18');
  });
  it('după miezul nopții în România, data României e cea următoare', () => {
    // 22:30 UTC = 00:30 în România, deja 18 dec.
    expect(zilaListei('2026-12-17T22:30:00.000Z')).toBe('2026-12-19');
  });
  it('vara se ține cont de ora de vară', () => {
    expect(zilaListei('2026-07-01T21:30:00.000Z')).toBe('2026-07-03');
  });
});

describe('sincronizare', () => {
  beforeEach(() => vi.resetModules());
  it('fără token nu face nimic', async () => {
    const { sincronizeaza } = await import('./whatsapp');
    expect(await sincronizeaza()).toBeUndefined();
  });
});
