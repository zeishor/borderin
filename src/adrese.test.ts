import { describe, expect, it } from 'vitest';
import { adreseDinText, textDinAdrese } from './adrese';
import { locuri } from './nav';
import { opririDinRezervari } from './ruta';

describe('adrese pe pasager', () => {
  it('o singură adresă rămâne simplă, fără (N pax)', () => {
    expect(textDinAdrese(['Giroc, Str. A 5', 'Giroc, Str. A 5', ''])).toBe('Giroc, Str. A 5');
  });

  it('adresele diferite devin opriri separate; cele la fel se grupează; golurile merg la prima adresă', () => {
    expect(textDinAdrese(['Lugoj, Str. B 1', 'Giroc, Str. A 5', 'Lugoj, Str. B 1', ''])).toBe('Lugoj, Str. B 1 (3 pax) + Giroc, Str. A 5');
    expect(textDinAdrese(['Arad, Str. C 2', 'Sag, Str. D 3'])).toBe('Arad, Str. C 2 + Sag, Str. D 3');
  });

  it('fără nicio adresă completată nu schimbă nimic', () => {
    expect(textDinAdrese(['', ' ', ''])).toBeUndefined();
  });

  it('textul existent se desface pe locuri, pentru câmpurile de pe rezervare', () => {
    expect(adreseDinText('Lugoj, Str. B 1 (2 pax) + Giroc, Str. A 5', 4)).toEqual(['Lugoj, Str. B 1', 'Lugoj, Str. B 1', 'Giroc, Str. A 5', '']);
    expect(adreseDinText(undefined, 3)).toEqual(['', '', '']);
    expect(adreseDinText('Arad', 1)).toEqual(['Arad']);
  });

  it('dus-întors prin text și înapoi păstrează adresele', () => {
    const adrese = ['Lugoj, Str. B 1', 'Giroc, Str. A 5', 'Lugoj, Str. B 1'];
    const text = textDinAdrese(adrese)!;
    expect(adreseDinText(text, 3).sort()).toEqual([...adrese].sort());
  });

  it('planul de rută primește fiecare adresă ca oprire separată (nav.locuri)', () => {
    const text = textDinAdrese(['Lugoj, Str. B 1', 'Giroc, Str. A 5', 'Lugoj, Str. B 1'])!;
    expect(locuri(text)).toEqual(['Lugoj, Str. B 1', 'Giroc, Str. A 5']);
  });

  it('calculatorul de rută face o oprire pe adresă, cu pasagerii adunați', () => {
    const r = { id: '1', directie: 'retur', nume: 'Test', telefoane: [], pasageri: 4, lasare: textDinAdrese(['Lugoj, Str. B 1', 'Giroc, Str. A 5', 'Lugoj, Str. B 1', '']) } as never;
    const opriri = opririDinRezervari([r], 'retur');
    expect(opriri.map((o) => [o.adresa, o.pasageri])).toEqual([['Lugoj, Str. B 1', 3], ['Giroc, Str. A 5', 1]]);
  });
});
