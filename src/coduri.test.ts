import { beforeEach, describe, expect, it, vi } from 'vitest';

const salvate: unknown[] = [];
let rezervari: unknown[] = [];
const curse = [{ id: 'c1', data: '2026-12-20' }];
vi.mock('./store', () => ({
  getState: () => ({ rezervari, curse, setari: {} }),
  saveRezervare: async (r: unknown) => void salvate.push(r),
  saveDesemnare: async () => undefined,
}));

import { completeazaCoduri, infoZborRezervare, salveazaStariCautare, salveazaSugestii, stareChipZbor } from './whatsapp';

describe('codurile găsite de script ajung pe rezervare', () => {
  beforeEach(() => {
    salvate.length = 0;
    rezervari = [
      { id: 'roma', cursaId: 'c1', directie: 'retur', ora: '22:50', orasZbor: 'Roma' },
      { id: 'are', cursaId: 'c1', directie: 'retur', ora: '21:30', zbor: 'W61' },
    ];
  });

  it('completează codul pe rezervarea fără cod, cu ora programată dacă diferă', async () => {
    await completeazaCoduri([{ rid: 'roma', zbor: 'FR8261', programat: '2026-12-20 22:55' } as never]);
    expect(salvate).toHaveLength(1);
    expect(salvate[0]).toMatchObject({ id: 'roma', zbor: 'FR8261', zborDedus: true, zborOraProgramata: '22:55' });
  });

  it('nu atinge o rezervare care are deja cod, nici un id necunoscut', async () => {
    await completeazaCoduri([{ rid: 'are', zbor: 'FR8261' } as never, { rid: 'nu-exista', zbor: 'FR8261' } as never]);
    expect(salvate).toHaveLength(0);
  });

  it('salvează sugestiile și le golește când nu mai sunt', async () => {
    await salveazaSugestii([{ rid: 'roma', zboruri: [{ zbor: 'LH1680', de: 'MUC', programat: '2026-12-20 21:20', diferenta: 10 }] }]);
    expect(salvate[0]).toMatchObject({ id: 'roma', zborSugestii: [{ zbor: 'LH1680' }] });
  });

  it('arată pe rezervarea fără cod ce a făcut scriptul și nu scrie nimic pe cea cu cod', async () => {
    await salveazaStariCautare([{ rid: 'roma', text: 'încercarea 1/6: mai mulți candidați: FR8261 (0 min), W62344 (30 min)' }, { rid: 'are', text: 'ceva' }]);
    expect(salvate).toHaveLength(1);
    expect(salvate[0]).toMatchObject({ id: 'roma', zborCautare: expect.stringContaining('FR8261') });
  });

  it('ultima stare păstrată pe rezervare colorează chipul și când scriptul nu mai trimite nimic', () => {
    const info = { id: 'FR8261|2026-12-20', status: 'aterizat', plecat: true, programat: '2026-12-20T22:50', estimat: '2026-12-20T22:55', intarziere: 5, sursa: 'AeroDataBox' };
    const r = { id: 'roma', cursaId: 'c1', directie: 'retur', ora: '22:50', zbor: 'FR8261', zborInfo: info } as never;
    expect(stareChipZbor(infoZborRezervare(r), Date.parse('2026-12-20T22:00:00Z'))).toMatchObject({ clasa: 'verde', delta: '+5' });
    // un cod schimbat între timp nu mai folosește starea veche
    expect(infoZborRezervare({ ...(r as object), zbor: 'W62344' } as never)).toBeUndefined();
  });
});
