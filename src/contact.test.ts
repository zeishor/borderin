import { describe, expect, it } from 'vitest';
import { MESAJE_IMPLICITE, mesajeDin, necontactati, textContact, umple, valori } from './contact';
import type { Cursa, Rezervare } from './types';

const rez = (patch: Partial<Rezervare> = {}) =>
  ({ id: 'r', cursaId: 'c', nume: 'Ana Pop', telefoane: [], plata: { stare: 'de_incasat', moneda: 'EUR' }, pasageri: 1, preluare: 'Arad, Str. Test 1', ora: '16:25', ...patch }) as Rezervare;
const cursa = { id: 'c', data: '2026-11-29' } as Cursa;

const text = (id: string) => MESAJE_IMPLICITE.find((m) => m.id === id)!.text;

describe('mesaje către pasageri', () => {
  it('completează preluarea și data', () => {
    const t = umple(text('salut'), rez(), cursa);
    expect(t).toContain('Arad, Str. Test 1');
    expect(t).toContain('29 noiembrie');
    expect(t).not.toContain('{');
    expect(umple(text('ajuns'), rez(), cursa)).toBe('Am ajuns la Arad, Str. Test 1. Vă aștept.');
  });
  it('toate variabilele din rezervare și cursă', () => {
    const r = rez({ preluare: 'Timișoara', lasare: 'Aeroport', zbor: 'FR5249', pasageri: 2 });
    const c = { ...cursa, destinatie: 'Budapesta' } as Cursa;
    expect(umple('{nume}|{prenume}|{ora}|{lasare}|{destinatie}|{origine}|{zbor}|{pasageri}', { ...r, directie: 'dus' }, c)).toBe('Ana Pop|Ana|16:25|Aeroport|Budapesta|Timișoara|FR5249|2');
    // La retur pasagerul pleacă din destinația cursei și ajunge la adresa lui (aici, fără oraș recunoscut, textul ei).
    expect(umple('{origine} → {destinatie}', { ...r, directie: 'retur', lasare: 'Timișoara' }, c)).toBe('Budapesta → Timișoara');
  });
  it('ce lipsește rămâne gol; variabilă necunoscută rămâne cum e; {adresa} merge ca {preluare}', () => {
    expect(umple('La {preluare}.', rez({ preluare: undefined }), cursa)).toBe('La .');
    expect(umple('{altceva} {adresa}', rez(), cursa)).toBe('{altceva} Arad, Str. Test 1');
    expect(valori(rez({ plata: { stare: 'achitat', moneda: 'EUR' } as Rezervare['plata'] }), cursa).suma).toBe('');
  });
  it('mesajele vechi (salut + am ajuns) se păstrează; fără nimic, cele implicite', () => {
    expect(mesajeDin({ mesajSalut: 'Salut {nume}', mesajAjuns: 'Gata' }).map((m) => m.text)).toEqual(['Salut {nume}', 'Gata']);
    expect(mesajeDin(undefined)).toBe(MESAJE_IMPLICITE);
    expect(mesajeDin({ mesaje: [] })).toEqual([]);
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
  it('destinația la retur e orașul în care e lăsat pasagerul, nu mereu Timișoara', () => {
    const baza = ['Centru', 'Timișoara', 'Arad', 'Moșnița Nouă'].map((nume, i) => ({ nume, ascii: nume.normalize('NFD').replace(/\p{M}/gu, ''), judet: '', lat: 45.7, lon: 21.3, pop: i + 1 }));
    const c = { ...cursa, destinatie: 'Budapesta' } as Cursa;
    const dest = (lasare?: string) => umple('{destinatie}', rez({ directie: 'retur', lasare }), c, baza);
    expect(dest('Arad')).toBe('Arad');
    expect(dest('Arad centru')).toBe('Arad');
    expect(dest('Arad, Str. Test 1')).toBe('Arad');
    expect(dest('Strada Test 5, 310001 Arad, România')).toBe('Arad');
    expect(dest('MOTELUTU-MOSNITA NOUA')).toBe('Moșnița Nouă');
    expect(dest('Str. Test 1')).toBe('Timișoara');
    expect(dest('Satul Necunoscut')).toBe('Satul Necunoscut');
    expect(dest(undefined)).toBe('Timișoara');
    expect(umple('{origine}', rez({ directie: 'dus', preluare: 'Arad, Str. Test 1' }), c, baza)).toBe('Arad');
  });
});
