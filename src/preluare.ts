import { cheieAdresa, type Orar } from './ruta';
import type { PlanPreluare, Rezervare } from './types';

/** Starea unui card de rezervare pe traseul de preluare. */
export type StarePreluare = 'preluat' | 'urmeaza' | 'intarziat' | 'foarte-intarziat' | 'critic';

/** După câte minute de la ora planificată cardul trece la galben, portocaliu și roșu. */
export const PRAGURI_INTARZIERE = { galben: 1, portocaliu: 10, rosu: 20 } as const;

/** Numărul de ordine al rezervării în plan (de la 1): cea mai devreme oprire de la adresele ei de preluare. */
export function ordinePreluare(plan: PlanPreluare | undefined, r: Rezervare): { nr: number; cheie: string } | undefined {
  if (!plan || r.directie !== 'dus') return undefined;
  let gasit: { nr: number; cheie: string } | undefined;
  for (const parte of (r.preluare ?? '').split(/\s+\+\s+/)) {
    const cheie = cheieAdresa(parte.replace(/\s*\([^()]*\)\s*$/, ''));
    const i = plan.opriri.findIndex((o) => o.cheie === cheie);
    if (i >= 0 && (!gasit || i + 1 < gasit.nr)) gasit = { nr: i + 1, cheie };
  }
  return gasit;
}

/**
 * Starea cardului: preluat, în așteptare, sau întârziat față de ora planificată.
 * `acum` și orele din orar sunt în minute de la miezul nopții; întârzierea se judecă doar în ziua cursei (`inZiuaCursei`).
 */
export function starePreluare(preluat: boolean, oraPlanificata: number | undefined, acum: number, inZiuaCursei: boolean): StarePreluare {
  if (preluat) return 'preluat';
  if (oraPlanificata === undefined || !inZiuaCursei) return 'urmeaza';
  const intarziere = acum - oraPlanificata;
  if (intarziere >= PRAGURI_INTARZIERE.rosu) return 'critic';
  if (intarziere >= PRAGURI_INTARZIERE.portocaliu) return 'foarte-intarziat';
  if (intarziere >= PRAGURI_INTARZIERE.galben) return 'intarziat';
  return 'urmeaza';
}

export interface CardPreluare {
  nr: number;
  stare: StarePreluare;
  /** Ora planificată de preluare, în minute; lipsește fără orar. */
  ora?: number;
  /** Următorul de preluat: doar pe el albastrul pâlpâie. */
  urmator: boolean;
}

/** Cardurile de la dus, după numărul de ordine din plan. Fără plan nu există carduri colorate. */
export function cardurilePreluare(
  plan: PlanPreluare | undefined,
  orar: Orar | undefined,
  rezervari: Rezervare[],
  acum: number,
  inZiuaCursei: boolean,
): Map<string, CardPreluare> {
  const carduri = new Map<string, CardPreluare>();
  for (const r of rezervari) {
    const o = ordinePreluare(plan, r);
    if (!o) continue;
    const ora = orar?.opriri.find((x) => x.cheie === o.cheie)?.ora;
    carduri.set(r.id, { nr: o.nr, ora, stare: starePreluare(!!r.preluat, ora, acum, inZiuaCursei), urmator: false });
  }
  const urmator = [...carduri.entries()].filter(([id]) => !rezervari.find((r) => r.id === id)?.preluat).sort((a, b) => a[1].nr - b[1].nr)[0];
  if (urmator) urmator[1].urmator = true;
  return carduri;
}
