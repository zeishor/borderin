/** Ce s-a întâmplat cu un serviciu de rute; de ea depinde dacă îl mai încercăm sau trecem la următorul. */
export type TipEroare =
  /** Cota lunară e epuizată: serviciul se ocolește până la începutul lunii următoare. */
  | 'cota'
  /** Prea multe cereri într-un timp scurt: o pauză scurtă. */
  | 'pauza'
  /** Cheia lipsește sau nu e acceptată: se ocolește un timp, până o corectezi. */
  | 'cheie'
  | 'retea'
  | 'alta';

export class EroareRuta extends Error {
  constructor(
    mesaj: string,
    public tip: TipEroare,
  ) {
    super(mesaj);
  }
}
