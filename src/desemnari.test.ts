import { describe, expect, it } from 'vitest';
import { acelasiSofer, normalizeazaMasina, parseLista, unde } from './desemnari';

// Liste inventate, cu forma celor reale (nume și mașini false).
const LISTA = `MODIFICARE - 00:00 TM-Marcel 444ZBO, 03:45 TM-Tudor 45ZBO, dupa retur 11:00 Radu cu 84ZBO, 09:00 TM-Vlad 222ZBO, 11:00 AR-Costel 777ZBO, 14:30 SAG-Paul 86ZBO, Ionut 2 dupa retur de 22:00 la Budapesta cu 111ZBO, Emil dupa retur de 22:45 la Budapesta cu 88ZBO, Alex F. preia la 03:00 pentru Belgrad cu 14ZBO, Nelu Taxi preia pentru Belgrad la 07:00 cu masina personala, Dan preia din Belgrad la 11:30 cu 39ZBO, Mihai pick-up from Belgrad at 17:05 with 37ZBO, Sandu preia pentru Viena cu SPRINTER 23 LOCURI, Gigi locala la 05:00, Fane locala cu 33ZBO, Relu locale cu 70ZBO.`;

describe('numărul mașinii', () => {
  it('cu una sau două cifre e din Timișoara, cu trei din București', () => {
    expect(normalizeazaMasina('22')).toBe('TM22ZBO');
    expect(normalizeazaMasina('5')).toBe('TM5ZBO');
    expect(normalizeazaMasina('111')).toBe('B111ZBO');
  });
});

describe('parseLista', () => {
  const l = parseLista(LISTA);
  const dupa = (nume: string) => l.find((i) => i.sofer === nume)!;

  it('ia toate rândurile, fără prefixul MODIFICARE', () => {
    expect(l).toHaveLength(16);
    expect(l[0].text.startsWith('MODIFICARE')).toBe(false);
  });
  it('rând de plecare: ora, codul localității, șoferul și mașina (și cu numărul lipit de ZBO)', () => {
    expect(dupa('Marcel')).toMatchObject({ tip: 'plecare', ora: '00:00', cod: 'TM', masina: 'B444ZBO' });
    expect(dupa('Costel')).toMatchObject({ tip: 'plecare', ora: '11:00', cod: 'AR', masina: 'B777ZBO' });
    expect(dupa('Paul')).toMatchObject({ cod: 'SAG', masina: 'TM86ZBO' });
  });
  it('„după retur” cu ora înaintea numelui sau după el', () => {
    expect(dupa('Radu')).toMatchObject({ tip: 'dupa-retur', ora: '11:00', masina: 'TM84ZBO' });
    expect(dupa('Ionut 2')).toMatchObject({ tip: 'dupa-retur', ora: '22:00', locatie: 'Budapesta', masina: 'B111ZBO' });
  });
  it('preia: ora și locul, în română și în engleză', () => {
    expect(dupa('Alex F')).toMatchObject({ tip: 'preia', ora: '03:00', locatie: 'Belgrad', masina: 'TM14ZBO' });
    expect(dupa('Dan')).toMatchObject({ tip: 'preia', ora: '11:30', locatie: 'Belgrad' });
    expect(dupa('Mihai')).toMatchObject({ tip: 'preia', ora: '17:05' });
  });
  it('mașină fără număr se păstrează ca text', () => {
    expect(dupa('Nelu Taxi')).toMatchObject({ ora: '07:00', masina: undefined, masinaText: 'masina personala' });
    expect(dupa('Sandu').masinaText).toBe('SPRINTER 23 LOCURI');
  });
  it('curse locale, cu sau fără oră și mașină', () => {
    expect(dupa('Gigi')).toMatchObject({ tip: 'local', ora: '05:00', masina: undefined });
    expect(dupa('Fane')).toMatchObject({ tip: 'local', masina: 'TM33ZBO' });
    expect(dupa('Relu')).toMatchObject({ tip: 'local', masina: 'B70ZBO'.replace('B', 'TM') });
  });
  it('lista pe rânduri noi, cu mai multe ore la curse locale', () => {
    const x = parseLista('08:30 TM-Vasile 16 ZBO\nVasile locală la 00:45/09:00/14:00 și 17:00 cu 70 ZBO');
    expect(x).toHaveLength(2);
    expect(x[0]).toMatchObject({ sofer: 'Vasile', masina: 'TM16ZBO' });
    expect(x[1].ore).toEqual(['00:45', '09:00', '14:00', '17:00']);
  });
  it('numele cu cifră e altă persoană decât cel fără', () => {
    expect(acelasiSofer('Bogdan 2', 'bogdan 2')).toBe(true);
    expect(acelasiSofer('Bogdan 2', 'Bogdan')).toBe(false);
    expect(acelasiSofer('Alin F.', 'alin f')).toBe(true);
  });
});

describe('unde e mașina', () => {
  const zile = new Map([
    ['2026-12-17', parseLista('07:00 TM-Marcel 111ZBO, 09:00 TM-Tudor 22ZBO')],
    ['2026-12-18', parseLista('07:00 TM-Vlad 111ZBO, Ionut 2 dupa retur de 22:00 la Budapesta cu 111ZBO, Radu locala cu 33ZBO')],
  ]);
  it('desemnată ieri: la acel șofer, cu ora cursei', () => {
    expect(unde('TM22ZBO', '2026-12-18', '22:00', 'Ionut 2', zile)).toMatchObject({ nivel: 'la-sofer', text: expect.stringContaining('Tudor') });
  });
  it('folosită azi mai devreme: la șoferul acela, cu ora cursei de azi', () => {
    const r = unde('B111ZBO', '2026-12-18', '22:00', 'Ionut 2', zile);
    expect(r.nivel).toBe('la-sofer');
    expect(r.text).toContain('Vlad');
    expect(r.text).toContain('07:00');
  });
  it('nedesemnată ieri și nici azi mai devreme: în parcare', () => {
    expect(unde('TM33ZBO', '2026-12-18', '10:00', 'Ionut 2', zile).nivel).toBe('parcare');
  });
  it('fără lista de ieri nu pretinde că știe', () => {
    expect(unde('TM33ZBO', '2026-12-18', '10:00', 'Ionut 2', new Map([['2026-12-18', []]])).nivel).toBe('necunoscut');
  });
  it('rândul tău mai devreme în aceeași zi nu se numără ca „altcineva”', () => {
    const z = new Map([['2026-12-18', parseLista('07:00 TM-Ionut 2 111ZBO, Ionut 2 dupa retur de 22:00 la Budapesta cu 111ZBO')], ['2026-12-17', []]]);
    expect(unde('B111ZBO', '2026-12-18', '22:00', 'Ionut 2', z).text).toContain('tine');
  });
});
