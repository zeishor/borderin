import { waLink } from './phone';
import type { Contact, Cursa, Rezervare } from './types';

export const MESAJ_SALUT =
  'Bună ziua! Sunt șoferul dumneavoastră pentru cursa din {data}. Preluarea: {adresa}. Vă rog să confirmați. Mulțumesc!';
export const MESAJ_AJUNS = 'Am ajuns la {adresa}. Vă aștept.';

/** „2026-12-08" → „8 decembrie". */
function ziLunga(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long' });
}

/** Completează {nume}, {data}, {adresa} și {ora} într-un șablon de mesaj. */
export function umple(sablon: string, r: Rezervare, cursa?: Cursa): string {
  const valori: Record<string, string> = {
    nume: r.nume,
    data: cursa ? ziLunga(cursa.data) : '',
    adresa: r.preluare ?? '',
    ora: r.ora ?? '',
  };
  return sablon.replace(/\{(nume|data|adresa|ora)\}/g, (_, k: string) => valori[k]);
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
