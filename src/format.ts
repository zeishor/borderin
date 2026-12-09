import { MONEDE, SIMBOL, zero } from './monede';
import { sumeDinText } from './parser';
import { inRon } from './curs';
import type { Cursa, Cursuri, Incasat, Moneda, MonedaBilet, Plata, Rezervare } from './types';

export function azi(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fmtData(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ro-RO', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function fmtSuma(suma: number, moneda: Moneda): string {
  return `${suma.toLocaleString('ro-RO')} ${SIMBOL[moneda]}`;
}

export interface Suma {
  suma: number;
  moneda: Moneda;
}

type Totaluri = Record<Moneda, number>;

/**
 * Variantele de plată: suma setată, plus cele din prețul scris (ex. 40 € sau 220 lei).
 * Dacă mesajul nu dă preț în lei, se adaugă cel calculat din euro, la `leiPeEuro`.
 */
export function optiuniPlata(p: Plata, leiPeEuro = 0): Suma[] {
  const lista: Suma[] = [];
  const adauga = (x: Suma) => {
    if (x.suma > 0 && !lista.some((y) => y.suma === x.suma && y.moneda === x.moneda)) lista.push(x);
  };
  if (p.suma) adauga({ suma: p.suma, moneda: p.moneda });
  for (const x of sumeDinText(p.notaPret ?? '')) adauga(x);
  const euro = lista.find((x) => x.moneda === 'EUR');
  if (euro && leiPeEuro > 0 && !lista.some((x) => x.moneda === 'RON')) {
    adauga({ suma: Math.round(euro.suma * leiPeEuro), moneda: 'RON' });
  }
  return lista;
}

/** Plățile primite pentru preț, din formatul vechi (o plată) și cel nou (o listă). */
export const incasariDin = (p: Plata): Incasat[] => [...(p.incasat ? [p.incasat] : []), ...(p.incasari ?? [])];

/** Cât din preț mai e de plătit (0–1). Neachitat și fără nicio plată = 1; „achitat" din mesaj = 0. */
export function fractieRamasa(p: Plata): number {
  if (p.stare === 'achitat') return 0;
  const platit = incasariDin(p).reduce((t, x) => t + (x.acopera ?? 1), 0);
  const ramas = Math.max(0, Math.round((1 - platit) * 1e6) / 1e6);
  // Diferențele de curs lasă resturi de câțiva bani: sub ~0,5 în moneda prețului (2 lei) nu mai contează.
  if (p.suma && ramas * p.suma < (p.moneda === 'RON' ? 2 : 0.5)) return 0;
  return ramas;
}

/** Prețul e plătit complet (sau rămas datorie la firmă): nu mai e nimic de încasat. */
export const estePlatit = (p: Plata): boolean => !!p.datorie || !!p.anulata || fractieRamasa(p) <= 0.005;

/** Cât de mult din prețul rezervării acoperă o sumă (0–1+): în aceeași monedă, într-o variantă a prețului (ex. 220 lei) sau după curs. */
export function acoperire(p: Plata, x: Suma, leiPeEuro: number, cursuri: Cursuri): number | undefined {
  if (!p.suma) return undefined;
  if (x.moneda === p.moneda) return x.suma / p.suma;
  const varianta = optiuniPlata(p, leiPeEuro).find((o) => o.moneda === x.moneda);
  if (varianta) return x.suma / varianta.suma;
  const platit = inRon(x.suma, x.moneda, cursuri);
  const pret = inRon(p.suma, p.moneda, cursuri);
  return platit === undefined || pret === undefined ? undefined : platit / pret;
}

/** Ce mai e de plătit, în fiecare variantă a prețului (40 € / 220 lei), după plățile parțiale primite. */
export function restOptiuni(p: Plata, leiPeEuro = 0): Suma[] {
  const fr = fractieRamasa(p);
  return optiuniPlata(p, leiPeEuro).map((o) => ({ suma: Math.round(o.suma * fr * 100) / 100, moneda: o.moneda }));
}

/** Datoriile clienților față de firmă, pe monede (nu sunt de încasat de șofer). */
export function datorii(rezervari: Rezervare[]): Totaluri {
  const total: Totaluri = zero();
  for (const r of rezervari) if (r.plata.datorie) total[r.plata.datorie.moneda] += r.plata.datorie.suma;
  return total;
}

/** Sumele rămase de încasat (rezervări neachitate și neîncasate), separat pe monede. */
export function deIncasat(rezervari: Rezervare[]): Totaluri {
  const total: Totaluri = zero();
  for (const r of rezervari) {
    if (r.plata.stare === 'de_incasat' && !r.plata.datorie && !r.plata.anulata && r.plata.suma) total[r.plata.moneda] += Math.round(r.plata.suma * fractieRamasa(r.plata) * 100) / 100;
    for (const x of r.plata.extra ?? []) if (!x.incasat) total[x.moneda] += x.suma;
  }
  return total;
}

function totalPlati(rezervari: Rezervare[], revolut: boolean): Totaluri {
  const total: Totaluri = zero();
  for (const r of rezervari) {
    for (const x of [...incasariDin(r.plata), ...(r.plata.extra ?? []).map((e) => e.incasat)]) {
      if (x && !!x.revolut === revolut) total[x.moneda] += x.suma;
    }
  }
  return total;
}

/** Banii încasați în mână de șofer (cei care intră în decont), separat pe monede. */
export const incasat = (rezervari: Rezervare[]) => totalPlati(rezervari, false);

/** Banii plătiți de clienți pe Revolut: încasați, dar nu sunt la șofer. */
export const peRevolut = (rezervari: Rezervare[]) => totalPlati(rezervari, true);

export function textBani(t: Totaluri): string {
  const parti = MONEDE.filter((m) => t[m] > 0).map((m) => fmtSuma(t[m], m));
  return parti.length ? parti.join(' + ') : '—';
}

export const textDeIncasat = (rezervari: Rezervare[]) => textBani(deIncasat(rezervari));
export const textIncasat = (rezervari: Rezervare[]) => textBani(incasat(rezervari));
export const textRevolut = (rezervari: Rezervare[]) => textBani(peRevolut(rezervari));
/** Mai e ceva de încasat la aceste rezervări (inclusiv restanțe)? */
export const areDeIncasat = (rezervari: Rezervare[]) => MONEDE.some((m) => deIncasat(rezervari)[m] > 0);
export const arePlataIncasata = (rezervari: Rezervare[]) => MONEDE.some((m) => incasat(rezervari)[m] > 0);

export function titluCursa(c: Cursa): string {
  return `Timișoara – ${c.destinatie || 'destinație?'}`;
}

export function totalPasageri(rezervari: Rezervare[]): number {
  return rezervari.reduce((n, r) => n + r.pasageri, 0);
}

export function fmtSumaBilet(suma: number, moneda: MonedaBilet): string {
  const simbol = { HUF: 'Ft', EUR: '€', RON: 'lei' }[moneda];
  return `${suma.toLocaleString('ro-RO')} ${simbol}`;
}

/** Totalul cheltuielilor din bilete, separat pe monede. */
export function textCheltuieli(bilete: { suma?: number; moneda: MonedaBilet }[]): string {
  const total: Partial<Record<MonedaBilet, number>> = {};
  for (const b of bilete) if (b.suma) total[b.moneda] = (total[b.moneda] ?? 0) + b.suma;
  const parti = (['HUF', 'EUR', 'RON'] as MonedaBilet[]).filter((m) => total[m]).map((m) => fmtSumaBilet(total[m]!, m));
  return parti.length ? parti.join(' + ') : '—';
}

/** „2026-11-16T10:45" → „16 nov, 10:45". */
export function fmtMoment(iso: string): string {
  const [d, t] = iso.split('T');
  const [y, m, z] = d.split('-').map(Number);
  const zi = new Date(y, m - 1, z).toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' });
  return `${zi}, ${t ?? ''}`;
}
