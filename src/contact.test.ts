import { describe, expect, it } from 'vitest';
import { MESAJ_AJUNS, MESAJ_SALUT, necontactati, textContact, umple } from './contact';
import type { Cursa, Rezervare } from './types';

const rez = (patch: Partial<Rezervare> = {}) =>
  ({ id: 'r', cursaId: 'c', nume: 'Ana Pop', telefoane: [], preluare: 'Arad, Str. Test 1', ora: '16:25', ...patch }) as Rezervare;
const cursa = { id: 'c', data: '2026-11-29' } as Cursa;

describe('mesaje către pasageri', () => {
  it('completează adresa și data', () => {
    const t = umple(MESAJ_SALUT, rez(), cursa);
    expect(t).toContain('Arad, Str. Test 1');
    expect(t).toContain('29 noiembrie');
    expect(t).not.toContain('{');
    expect(umple(MESAJ_AJUNS, rez(), cursa)).toBe('Am ajuns la Arad, Str. Test 1. Vă aștept.');
  });
  it('nume și oră, dacă șablonul le cere; fără adresă rămâne gol', () => {
    expect(umple('{nume} la {ora}', rez(), cursa)).toBe('Ana Pop la 16:25');
    expect(umple('La {adresa}.', rez({ preluare: undefined }), cursa)).toBe('La .');
  });
});

describe('contactare', () => {
  it('necontactați = fără contactare marcată', () => {
    const lista = [rez({ id: 'a' }), rez({ id: 'b', contactat: { la: 1, canal: 'whatsapp' } })];
    expect(necontactati(lista).map((r) => r.id)).toEqual(['a']);
  });
  it('textul arată ora și canalul; din altă zi, cu data', () => {
    const la = new Date(2026, 10, 29, 14, 32).getTime();
    expect(textContact({ la, canal: 'whatsapp' }, new Date(2026, 10, 29, 20, 0).getTime())).toBe('14:32 · WhatsApp');
    expect(textContact({ la, canal: 'telefon' }, new Date(2026, 10, 30, 9, 0).getTime())).toMatch(/29.*14:32 · telefon/);
  });
});
