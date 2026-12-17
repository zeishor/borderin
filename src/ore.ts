import { norm } from './preturi';
import type { Rezervare, Setari } from './types';

type SetariOre = Pick<Setari, 'oreInainteZbor' | 'drumDusOre' | 'diferentaFusOre'>;

export const IN_UNGARIA = /budapest|ungaria|hungary|debrecen|szeged|pecs|gyor|miskolc/;

function minute(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Orele de decolare (minute) din rezervările de dus: ora din mesajele de dus e mereu a zborului. */
export function oreZbor(rezervari: Rezervare[]): number[] {
  return rezervari.filter((r) => r.directie === 'dus' && r.ora).map((r) => minute(r.ora!));
}

/**
 * Ore propuse din rezervări, când dispecerul nu le-a scris:
 * - plecare din Timișoara = cel mai devreme zbor (la dus) + diferența de fus (Ungaria) − orele dinainte de zbor − drumul, rotunjit în jos la 30 de minute;
 * - retur = cea mai târzie oră de preluare de la destinație (la retur).
 * La dus, ora din mesaj e mereu ora decolării; la retur, ora e a preluării.
 */
export function oreSugerate(rezervari: Rezervare[], setari: SetariOre, destinatie = ''): { plecare?: string; retur?: string } {
  const zboruri = oreZbor(rezervari);
  const preluari = rezervari.filter((r) => r.directie === 'retur' && r.ora).map((r) => minute(r.ora!));
  const rezultat: { plecare?: string; retur?: string } = {};
  if (zboruri.length) {
    // Ora zborului e locală; în Ungaria e cu o oră în urma României, deci plecarea din Timișoara se mută mai târziu.
    const fus = IN_UNGARIA.test(norm(destinatie)) ? setari.diferentaFusOre : 0;
    const brut = Math.min(...zboruri) + Math.round((fus - setari.oreInainteZbor - setari.drumDusOre) * 60);
    rezultat.plecare = hhmm(Math.max(0, Math.floor(brut / 30) * 30));
  }
  if (preluari.length) rezultat.retur = hhmm(Math.max(...preluari));
  return rezultat;
}

export interface PlecarePentruAterizare {
  /** HH:MM, plecarea din Timișoara. */
  ora: string;
  /** HH:MM, ora de la care se calculează: aterizarea ultimului zbor (ora de la ultima rezervare de retur). */
  aterizare: string;
  /** Plecarea cade în ziua dinaintea cursei (aterizare dimineața devreme). */
  ziPrecedenta: boolean;
}

/**
 * Cursă doar cu retur: la ce oră să pleci din Timișoara ca să ajungi aproximativ când aterizează ultimul zbor
 * (ora de retur = aterizarea / preluarea de la aeroport). Aceeași durată de drum și același fus ca la dus; rotunjit în jos la 30 de minute,
 * ca să ajungi puțin mai devreme, nu mai târziu. Cu cel puțin o rezervare de dus nu se propune nimic: plecarea se calculează din zboruri.
 */
export function plecarePentruAterizare(
  rezervari: Pick<Rezervare, 'directie' | 'ora'>[],
  setari: Pick<Setari, 'drumDusOre' | 'diferentaFusOre'>,
  destinatie = '',
): PlecarePentruAterizare | undefined {
  if (rezervari.some((r) => r.directie === 'dus')) return undefined;
  const aterizari = rezervari.filter((r) => r.directie === 'retur' && r.ora).map((r) => minute(r.ora!));
  if (!aterizari.length) return undefined;
  const ultima = Math.max(...aterizari);
  // Ora de la aeroport e locală (Ungaria e cu o oră în urma României), deci plecarea din Timișoara se mută mai târziu.
  const fus = IN_UNGARIA.test(norm(destinatie)) ? setari.diferentaFusOre : 0;
  const brut = ultima + Math.round((fus - setari.drumDusOre) * 60);
  const normalizat = ((brut % 1440) + 1440) % 1440;
  return { ora: hhmm(Math.floor(normalizat / 30) * 30), aterizare: hhmm(ultima), ziPrecedenta: brut < 0 };
}

/** Textul sugestiei: „ultimul zbor aterizează la 17:20 → plecare 14:00". */
export const textPlecarePentruAterizare = (p: PlecarePentruAterizare) =>
  `Doar retur: ultimul zbor aterizează la ${p.aterizare}. Ca să ajungi atunci, pleci din Timișoara la ${p.ora}${p.ziPrecedenta ? ' (în ziua dinainte)' : ''}`;
