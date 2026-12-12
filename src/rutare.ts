// Serviciile de rute lucrează împreună: fiecare face ce știe mai bine, iar când unul și-a epuizat cota sau dă eroare se trece la următorul.
//   adrese pe hartă ........ TomTom (cel mai bun pe adrese din România), apoi openrouteservice
//   durate fără oră ........ Mapbox (cotă mare, 100.000 de elemente pe lună), apoi TomTom, apoi openrouteservice
//   durate la o oră anume .. Mapbox pe porțiuni, apoi TomTom (matrice cu trafic istoric)
//   o porțiune la o oră .... TomTom (trafic prezis), apoi Mapbox
import { EroareRuta } from './eroareruta';
import { blocheaza, disponibil, ETICHETE, inceputLunaUrmatoare, inregistreaza, type Furnizor } from './kvota';
import * as mapbox from './mapbox';
import * as ors from './ors';
import * as tomtom from './tomtom';
import type { Punct } from './types';

export interface Chei {
  tomtomCheie?: string;
  mapboxCheie?: string;
  orsCheie?: string;
}

type Matrice = (number | null)[][];
type Cand = { dateTime: string } | 'acum';

export interface Rute {
  /** Serviciul care găsește adresele (se păstrează în plan: adresele găsite cu alt serviciu se caută din nou). */
  nume?: 'tomtom' | 'ors' | 'mapbox';
  /** Există cel puțin un serviciu cu trafic prezis pe oră. */
  traficPrezis: boolean;
  /** Ce nu a mers și s-a ocolit (cotă epuizată, cheie greșită, eroare), de arătat șoferului. */
  probleme: Set<string>;
  cautaAdresa: (variante: string[], localitate: string, strada: string) => Promise<ors.Gasit | undefined>;
  /** Rezultatele posibile pentru o adresă, ca șoferul să aleagă (doar TomTom). */
  candidate: (variante: string[], localitate: string, strada: string) => Promise<ors.Gasit[]>;
  matrice: (puncte: Punct[]) => Promise<Matrice>;
  matriceLa: (puncte: Punct[], cand: Cand) => Promise<Matrice>;
  durataLa: (a: Punct, b: Punct, cand: Cand) => Promise<number | null>;
}

interface Varianta<T> {
  f: Furnizor;
  /** Cât din cota lunară consumă cererea (aproximativ, cum numără serviciul). */
  cost: number;
  ruleaza: () => Promise<T>;
}

const ORA = 3600_000;

/** TomTom numără matricea: dacă ambele laturi sunt ≤5, origini × destinații; altfel latura mai mare × 5. */
export const costMatriceTomtom = (n: number) => (n <= 5 ? n * n : n * 5);

/** Încearcă variantele pe rând; trece peste cele epuizate, oprite sau care dau eroare, și le oprește pe cele cu cota sau cheia în probleme. */
async function incearca<T>(variante: Varianta<T>[], probleme: Set<string>): Promise<T> {
  let ultima: unknown;
  for (const v of variante) {
    if (!disponibil(v.f, v.cost)) {
      probleme.add(`${ETICHETE[v.f]}: cota lunară (sau o pauză) — am folosit altă sursă`);
      continue;
    }
    try {
      const r = await v.ruleaza();
      inregistreaza(v.f, v.cost);
      return r;
    } catch (e) {
      ultima = e;
      const acum = Date.now();
      if (e instanceof EroareRuta) {
        if (e.tip === 'cota') blocheaza(v.f, inceputLunaUrmatoare(acum), acum);
        else if (e.tip === 'pauza') blocheaza(v.f, acum + 10 * 60_000, acum);
        else if (e.tip === 'cheie') blocheaza(v.f, acum + ORA, acum);
      }
      probleme.add(`${ETICHETE[v.f]}: ${e instanceof Error ? e.message : 'eroare'}`);
    }
  }
  throw ultima ?? new EroareRuta('Niciun serviciu de rute disponibil acum (cote epuizate sau fără cheie).', 'alta');
}

export function rute(chei: Chei): Rute | undefined {
  const tt = chei.tomtomCheie?.trim();
  const mb = chei.mapboxCheie?.trim();
  const orsK = chei.orsCheie?.trim();
  if (!tt && !mb && !orsK) return undefined;
  const probleme = new Set<string>();

  return {
    nume: tt ? 'tomtom' : orsK ? 'ors' : undefined,
    traficPrezis: !!(tt || mb),
    probleme,
    async cautaAdresa(variante, localitate, strada) {
      const v: Varianta<ors.Gasit | undefined>[] = [];
      if (tt) v.push({ f: 'tomtom', cost: variante.length, ruleaza: () => tomtom.cautaAdresa(variante, localitate, strada, tt) });
      if (orsK) v.push({ f: 'ors', cost: 0, ruleaza: () => ors.cautaAdresa(variante, localitate, strada, orsK) });
      // Fără niciun serviciu de adrese, rămâne centrul localității (marcat aproximativ).
      return v.length ? incearca(v, probleme).catch(() => undefined) : undefined;
    },
    candidate(variante, localitate, strada) {
      if (!tt) return Promise.reject(new EroareRuta('Pentru lista de rezultate e nevoie de cheia TomTom.', 'cheie'));
      return incearca([{ f: 'tomtom', cost: 3, ruleaza: () => tomtom.candidate(variante, localitate, strada, tt) }], probleme);
    },
    matrice(puncte) {
      const n = puncte.length;
      const v: Varianta<Matrice>[] = [];
      if (mb) v.push({ f: 'mapbox', cost: n * n, ruleaza: () => mapbox.matrice(puncte, mb) });
      if (tt) v.push({ f: 'tomtom', cost: costMatriceTomtom(n), ruleaza: () => tomtom.matrice(puncte, tt) });
      if (orsK) v.push({ f: 'ors', cost: 0, ruleaza: () => ors.matrice(puncte, orsK) });
      return incearca(v, probleme);
    },
    matriceLa(puncte, cand) {
      const n = puncte.length;
      const v: Varianta<Matrice>[] = [];
      if (mb) v.push({ f: 'mapbox', cost: n * (n - 1), ruleaza: () => mapbox.matriceLa(puncte, cand, mb) });
      if (tt) v.push({ f: 'tomtom', cost: costMatriceTomtom(n), ruleaza: () => tomtom.matrice(puncte, tt, cand) });
      return incearca(v, probleme);
    },
    durataLa(a, b, cand) {
      const v: Varianta<number | null>[] = [];
      if (tt) v.push({ f: 'tomtom', cost: 1, ruleaza: () => tomtom.durataLa(a, b, cand, tt) });
      if (mb) v.push({ f: 'mapbox', cost: 1, ruleaza: () => mapbox.durataLa(a, b, cand, mb) });
      return incearca(v, probleme);
    },
  };
}
