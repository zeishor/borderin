import { IN_UNGARIA, oreZbor } from './ore';
import { norm } from './preturi';
import { AEROPORT, GRANITA, calculeazaOrar, calculeazaOrarInainte, durata, inMinute, type Orar } from './ruta';
import type { Cursa, Rezervare, Setari } from './types';

export interface OrarCursa {
  /** Primul zbor, în ora României (minute). */
  zbor?: number;
  /** Cât e Ungaria în urma României, în minute, dacă destinația e acolo. */
  fus: number;
  /** Ora până la care trebuie să fii la aeroport (minute). */
  tinta?: number;
  /** Ora zborului vine din ce a scris șoferul în plan, nu din rezervări. */
  zborScris: boolean;
  /** Ora la care trebuie să treci granița (minute), calculată din zbor. */
  iesire?: number;
  /** Orele de preluare și de plecare; lipsește fără plan sau fără oră de ieșire. */
  orar?: Orar;
  /** Când ar trebui să pleci ca să ajungi la timp (calculat înapoi, de la zbor), indiferent de ora aleasă de șofer. */
  plecareCalculata?: number;
  /** Șoferul a ales ora de plecare; orele de preluare se calculează înainte de la ea. */
  plecareAleasa: boolean;
}

type SetariOrar = Pick<Setari, 'diferentaFusOre' | 'oreInainteZbor' | 'minutePreluare' | 'minuteGranita'>;

/** Orarul unei curse din plan: de la ora primului zbor, înapoi până la fiecare preluare. */
export function orarCursa(cursa: Cursa, rezervari: Rezervare[], setari: SetariOrar): OrarCursa {
  const plan = cursa.plan;
  // Zborul cel mai devreme, în ora României.
  const dinRezervari = oreZbor(rezervari, setari.oreInainteZbor);
  const zborScris = dinRezervari.length === 0 && !!plan?.zbor;
  const zboruri = zborScris ? [inMinute(plan!.zbor!)] : dinRezervari;
  const fus = IN_UNGARIA.test(norm(cursa.destinatie)) ? setari.diferentaFusOre * 60 : 0;
  const zbor = zboruri.length ? Math.min(...zboruri) + fus : undefined;
  const tinta = zbor === undefined ? undefined : zbor - setari.oreInainteZbor * 60;
  // Granița se trece la ora la care ajungi la aeroport cu orele dinainte de zbor.
  const iesire = plan && tinta !== undefined ? Math.floor((tinta - durata(plan, GRANITA, AEROPORT)) / 5) * 5 : undefined;
  const inapoi = plan && iesire !== undefined ? calculeazaOrar(plan, iesire, setari.minutePreluare, setari.minuteGranita) : undefined;
  // Ora de plecare aleasă de șofer are prioritate: de la ea se calculează înainte, chiar fără oră de zbor.
  const aleasa = !!plan?.plecare && /^\d{1,2}:\d{2}$/.test(plan.plecare);
  const orar = aleasa ? calculeazaOrarInainte(plan!, inMinute(plan!.plecare!), setari.minutePreluare, setari.minuteGranita) : inapoi;
  return { zbor, zborScris, fus, tinta, iesire, orar, plecareCalculata: inapoi?.plecare, plecareAleasa: aleasa };
}
