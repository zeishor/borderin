import { norm } from './preturi';

/** Ce face șoferul din rândul listei zilnice a dispecerului. */
export type TipIntrare = 'plecare' | 'dupa-retur' | 'preia' | 'local' | 'altul';

export interface Intrare {
  /** Numele așa cum e scris în listă (ex. „Bogdan 2”). */
  sofer: string;
  tip: TipIntrare;
  /** Prima oră din rând (HH:MM). Pentru „după retur” e ora la care ajungi după pasageri. */
  ora?: string;
  /** Toate orele din rând (ex. curse locale la 00:45/09:00/14:00). */
  ore: string[];
  /** Codul localității de plecare sau al primului pasager (TM, AR, SAG, BILED…). */
  cod?: string;
  /** Numărul de înmatriculare normalizat (TM22ZBO, B111ZBO), când rândul are unul. */
  masina?: string;
  /** Mașina așa cum e scrisă, când nu are număr (Sprinter, Skoda nr. roșii, mașina personală). */
  masinaText?: string;
  /** Locul: „Budapesta” la „după retur”, „Belgrad” la „preia”. */
  locatie?: string;
  text: string;
}

/** „22” → TM22ZBO, „111” → B111ZBO (numerele cu trei cifre sunt din București). */
export function normalizeazaMasina(cifre: string): string {
  const n = String(Number(cifre));
  return `${n.length >= 3 ? 'B' : 'TM'}${n}ZBO`;
}

const ORA = /(\d{1,2})[:.](\d{2})/g;
const hhmm = (h: string, m: string) => `${h.padStart(2, '0')}:${m}`;
const ZBO = /(\d{1,3})\s*ZBO/i;
const CUVANT_CHEIE = /\s+(?:dupa\s+retur|după\s+retur|preia(?:u)?|pick-?up|local[ae]|cu|la|din|pentru)\b/i;

function curataNume(s: string): string {
  return s.replace(/^[\s\-–]+|[\s.,\-–]+$/g, '').replace(/\s+/g, ' ');
}

function parseRand(rand: string): Intrare {
  const text = rand.trim().replace(/\.$/, '');
  const ore = [...text.matchAll(ORA)].map((m) => hhmm(m[1], m[2]));
  const placa = ZBO.exec(text);
  const masina = placa ? normalizeazaMasina(placa[1]) : undefined;
  const dupaRetur = /dup[aă]\s+retur/i.test(text);
  const preia = /\bpreia(?:u)?\b|pick-?up/i.test(text);
  const local = /\blocal[ae]\b/i.test(text);
  const incepeCuOra = /^(?:dup[aă]\s+retur\s+)?\d{1,2}[:.]\d{2}\s/i.test(text);

  const tip: TipIntrare = dupaRetur ? 'dupa-retur' : preia ? 'preia' : local ? 'local' : incepeCuOra ? 'plecare' : 'altul';

  let sofer: string;
  let cod: string | undefined;
  if (incepeCuOra) {
    // „00:00 TM-Popan 444ZBO”, „04:00 TM-Alecu 66 ZBO”, „dupa retur 11:00 Freddy cu 84ZBO”.
    let rest = text.replace(/^(?:dup[aă]\s+retur\s+)?\d{1,2}[:.]\d{2}\s+/i, '');
    const c = /^([A-Za-zĂÂÎȘȚăâîșț]{2,6})-(?=\S)/.exec(rest);
    if (c) {
      cod = c[1].toUpperCase();
      rest = rest.slice(c[0].length);
    }
    const taiat = rest.split(/\s+cu\s+/i)[0].split(/\s+\d{1,3}\s*ZBO/i)[0];
    sofer = curataNume(taiat);
  } else {
    sofer = curataNume(text.split(CUVANT_CHEIE)[0]);
  }

  let masinaText: string | undefined;
  if (!masina) {
    const cu = /\bcu\s+(.+)$/i.exec(text);
    if (cu) masinaText = curataNume(cu[1]);
  }

  let locatie: string | undefined;
  if (tip === 'dupa-retur') locatie = /\bla\s+([A-ZĂÂÎȘȚ][\wăâîșț-]+)/.exec(text)?.[1];
  else if (tip === 'preia') locatie = /(?:pentru|din|from|la)\s+([A-ZĂÂÎȘȚ][\wăâîșț-]+)/.exec(text.replace(/\bla\s+\d{1,2}[:.]\d{2}/gi, ''))?.[1];

  return { sofer, tip, ora: ore[0], ore, cod, masina, masinaText, locatie, text };
}

/**
 * Lista zilnică a dispecerului: rânduri despărțite prin virgulă sau rând nou, uneori cu „MODIFICARE -” în față.
 * Rândurile fără oră, fără „preia/locală/după retur” și fără mașină sunt păstrate ca „altul”, ca să nu se piardă.
 */
export function parseLista(text: string): Intrare[] {
  const fara = text.replace(/^\s*MODIFICARE\s*[-–:]*\s*/i, '');
  return fara
    .split(/\n|,/)
    .map((r) => r.trim())
    .filter((r) => r.length > 2)
    .map(parseRand)
    .filter((i) => i.sofer);
}

/** Aceeași persoană, indiferent de majuscule, diacritice sau puncte („Bogdan 2” ≠ „Bogdan”). */
export const acelasiSofer = (a: string, b: string) => !!a && !!b && norm(a).replace(/[.\s]+/g, ' ').trim() === norm(b).replace(/[.\s]+/g, ' ').trim();

export const adaugaZile = (data: string, n: number): string => {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export interface LocatieMasina {
  nivel: 'parcare' | 'la-sofer' | 'necunoscut';
  text: string;
}

/**
 * Unde e mașina când ți-o desemnează: mai întâi rândurile ei din aceeași zi, mai devreme decât al tău,
 * apoi ziua dinainte. Fără rând ieri, mașina e în parcare; fără lista de ieri, nu se poate ști.
 */
export function unde(
  masina: string,
  data: string,
  oraMea: string | undefined,
  soferulMeu: string,
  zile: Map<string, Intrare[]>,
): LocatieMasina {
  const el = (i: Intrare) => (acelasiSofer(i.sofer, soferulMeu) ? 'tine' : i.sofer);
  const azi = (zile.get(data) ?? []).filter((i) => i.masina === masina);
  const maiDevreme = azi.filter((i) => i.ora && (!oraMea || i.ora < oraMea)).sort((a, b) => (a.ora! < b.ora! ? 1 : -1));
  if (maiDevreme.length) {
    const i = maiDevreme[0];
    return { nivel: 'la-sofer', text: `Mașina e la ${el(i)} cu cursa de la ${i.ora}.` };
  }
  const ieri = zile.get(adaugaZile(data, -1));
  if (!ieri) return { nivel: 'necunoscut', text: 'Nu am lista de ieri, deci nu știu unde e mașina.' };
  const ale = ieri.filter((i) => i.masina === masina).sort((a, b) => ((a.ora ?? '') < (b.ora ?? '') ? 1 : -1));
  if (ale.length) {
    const i = ale[0];
    return { nivel: 'la-sofer', text: `Ieri a fost desemnată lui ${el(i)}${i.ora ? `, cursa de la ${i.ora}` : ''}. Poate fi încă la el.` };
  }
  return { nivel: 'parcare', text: 'Mașina e în parcare (n-a fost desemnată ieri).' };
}
