import type { Cursa, Setari } from './types';

type SetariExtra = Pick<Setari, 'drumInapoiOre' | 'extraDupaOre' | 'extraRon'>;

/** Cât ține cursa: de la plecare (primul pasager) până la întoarcerea în Timișoara = ora de retur + drumul înapoi. Fără retur sau fără plecare nu se știe. */
export function oreCursa(cursa: Pick<Cursa, 'plecare' | 'retur'>, setari: Pick<Setari, 'drumInapoiOre'>): number | undefined {
  if (!cursa.plecare || !cursa.retur) return undefined;
  const min = (s: string) => {
    const [h, m] = s.split(':').map(Number);
    return h * 60 + m;
  };
  let durata = min(cursa.retur) - min(cursa.plecare);
  if (durata < 0) durata += 24 * 60; // returul trece de miezul nopții
  return durata / 60 + setari.drumInapoiOre;
}

/** Suma plătită în plus când cursa depășește pragul (ex. 50 lei peste 15 ore). 0 dacă nu se depășește sau nu e setată. */
export function extraCursa(cursa: Pick<Cursa, 'plecare' | 'retur'>, setari: SetariExtra): number {
  if (!(setari.extraRon > 0) || !(setari.extraDupaOre > 0)) return 0;
  const ore = oreCursa(cursa, setari);
  return ore !== undefined && ore > setari.extraDupaOre ? setari.extraRon : 0;
}
