import { textDeIncasat } from './format';
import { gaseste, type Loc } from './localitati';
import { waLink } from './phone';
import { curata, localitateDin } from './ruta';
import type { Contact, Cursa, MesajSablon, Rezervare } from './types';

const ORAS_BAZA = 'Timișoara';

/** Variabilele care se pot pune într-un mesaj; se completează din rezervare și din cursă. */
export const VARIABILE = [
  { cheie: 'nume', eticheta: 'Nume', exemplu: 'Ana Pop' },
  { cheie: 'prenume', eticheta: 'Prenume', exemplu: 'Ana' },
  { cheie: 'data', eticheta: 'Data cursei', exemplu: '8 decembrie' },
  { cheie: 'ora', eticheta: 'Ora din mesaj (zbor la dus, preluare la retur)', exemplu: '16:25' },
  { cheie: 'preluare', eticheta: 'Preluare', exemplu: 'Arad, Str. Test 1' },
  { cheie: 'lasare', eticheta: 'Lăsare', exemplu: 'Aeroport Budapesta' },
  { cheie: 'origine', eticheta: 'Plecare din (oraș)', exemplu: 'Timișoara' },
  { cheie: 'destinatie', eticheta: 'Destinația (oraș)', exemplu: 'Budapesta' },
  { cheie: 'zbor', eticheta: 'Zbor', exemplu: 'FR5249' },
  { cheie: 'pasageri', eticheta: 'Nr. pasageri', exemplu: '2' },
  { cheie: 'suma', eticheta: 'De plătit', exemplu: '40 €' },
] as const;

export type CheieVariabila = (typeof VARIABILE)[number]['cheie'];

export const MESAJE_IMPLICITE: MesajSablon[] = [
  {
    id: 'salut',
    titlu: 'Salut și confirmare',
    text: 'Bună ziua! Sunt șoferul dumneavoastră pentru cursa din {data}. Preluarea: {preluare}. Vă rog să confirmați. Mulțumesc!',
  },
  { id: 'ajuns', titlu: 'Am ajuns', text: 'Am ajuns la {preluare}. Vă aștept.' },
  { id: 'intarziere', titlu: 'Întârziere', text: 'Bună ziua! Voi întârzia puțin la {preluare}. Mulțumesc pentru înțelegere!' },
  { id: 'suma', titlu: 'Suma de plată', text: 'Suma pentru cursă este {suma}. Mulțumesc!' },
];

/** Mesajele din setările salvate; cele salvate de versiuni mai vechi (salut + „am ajuns") se păstrează ca mesaje. */
export function mesajeDin(salvate?: { mesaje?: MesajSablon[]; mesajSalut?: string; mesajAjuns?: string }): MesajSablon[] {
  if (salvate?.mesaje) return salvate.mesaje;
  if (salvate?.mesajSalut || salvate?.mesajAjuns) {
    return [
      { id: 'salut', titlu: 'Salut și confirmare', text: salvate.mesajSalut ?? '' },
      { id: 'ajuns', titlu: 'Am ajuns', text: salvate.mesajAjuns ?? '' },
    ].filter((m) => m.text);
  }
  return MESAJE_IMPLICITE;
}

/** „2026-12-08" → „8 decembrie". */
function ziLunga(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' });
}

/**
 * Orașul unei adrese, pentru mesaj: localitatea recunoscută (cu diacritice), altfel adresa curățată, ca să nu apară alt oraș
 * decât cel scris. Fără adresă: orașul de bază.
 */
function orasDin(adresa: string | undefined, baza: Loc[]): string {
  const curat = curata(adresa ?? '');
  if (!curat) return ORAS_BAZA;
  const nume = localitateDin(curat, baza);
  const stiuta = gaseste(nume, baza);
  if (stiuta) return stiuta.nume;
  // Fără localitate în text, `localitateDin` presupune Timișoara: o adresă de stradă din Timișoara.
  return nume === 'Timisoara' ? ORAS_BAZA : curat;
}

/** Valorile variabilelor pentru o rezervare; ce lipsește din mesaj rămâne gol. */
export function valori(r: Rezervare, cursa?: Cursa, baza: Loc[] = []): Record<CheieVariabila, string> {
  const nume = r.nume.trim();
  return {
    nume,
    prenume: nume.split(/\s+/)[0] ?? '',
    data: cursa ? ziLunga(cursa.data) : '',
    ora: r.ora ?? '',
    preluare: r.preluare ?? '',
    lasare: r.lasare ?? '',
    // La dus pasagerul pleacă de la adresa lui spre destinația cursei; la retur pleacă de acolo și ajunge la adresa lui.
    origine: r.directie === 'dus' ? orasDin(r.preluare, baza) : (cursa?.destinatie ?? ''),
    destinatie: r.directie === 'dus' ? (cursa?.destinatie ?? '') : orasDin(r.lasare, baza),
    zbor: r.zbor ?? '',
    pasageri: String(r.pasageri ?? ''),
    suma: textDeIncasat([r]).replace('—', ''),
  };
}

/** Completează variabilele {nume}, {data}, {preluare} etc. dintr-un mesaj. {adresa} e vechiul nume pentru {preluare}. */
export function umple(sablon: string, r: Rezervare, cursa?: Cursa, baza?: Loc[]): string {
  const v: Record<string, string> = { ...valori(r, cursa, baza), adresa: r.preluare ?? '' };
  return sablon.replace(/\{([a-z]+)\}/g, (tot, k: string) => (k in v ? v[k] : tot));
}

export function linkMesaj(numar: string, text: string): string {
  return `${waLink(numar)}?text=${encodeURIComponent(text)}`;
}

/** Rezervările la care încă nu s-a marcat nicio contactare. */
export const necontactati = (rezervari: Rezervare[]) => rezervari.filter((r) => !r.contactat);

const ETICHETE_CANAL: Record<Contact['canal'], string> = {
  whatsapp: 'WhatsApp',
  telefon: 'telefon',
  manual: 'marcat de tine',
};

/** „14:32 · WhatsApp"; din altă zi, cu data în față. */
export function textContact(c: Contact, acum = Date.now()): string {
  const d = new Date(c.la);
  const ora = d.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
  const astazi = d.toDateString() === new Date(acum).toDateString();
  const zi = astazi ? '' : `${d.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })}, `;
  return `${zi}${ora} · ${ETICHETE_CANAL[c.canal]}`;
}
