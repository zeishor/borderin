import { describe, expect, it } from 'vitest';
import { amintireBackup, citesteBackup } from './backup';

const ok = (date: unknown) => JSON.stringify({ format: 'borderin-backup', versiune: 1, exportat: '', date });

describe('citesteBackup', () => {
  it('acceptă un backup valid', () => {
    expect(citesteBackup(ok({ curse: [{ id: 'a' }], masini: [] })).date.curse).toHaveLength(1);
  });
  it('respinge JSON stricat', () => {
    expect(() => citesteBackup('{')).toThrow('JSON');
  });
  it('respinge alt fișier', () => {
    expect(() => citesteBackup('{"a":1}')).toThrow('backup Borderin');
  });
  it('respinge înregistrări fără id', () => {
    expect(() => citesteBackup(ok({ curse: [{ nume: 'x' }] }))).toThrow('curse');
  });
});

describe('amintireBackup', () => {
  const ZI = 24 * 60 * 60 * 1000;
  const acum = 100 * ZI;
  it('fără date nu amintește', () => {
    expect(amintireBackup({ areDate: false, acum })).toBeUndefined();
  });
  it('niciodată făcut: amintește', () => {
    expect(amintireBackup({ areDate: true, acum })).toEqual({ zile: null });
  });
  it('recent: nu amintește; după 7 zile: amintește', () => {
    expect(amintireBackup({ areDate: true, ultim: acum - 3 * ZI, acum })).toBeUndefined();
    expect(amintireBackup({ areDate: true, ultim: acum - 8 * ZI, acum })).toEqual({ zile: 8 });
  });
  it('amânat: nu amintește până trece ziua', () => {
    expect(amintireBackup({ areDate: true, amanat: acum + ZI / 2, acum })).toBeUndefined();
    expect(amintireBackup({ areDate: true, amanat: acum - 1, acum })).toEqual({ zile: null });
  });
});
