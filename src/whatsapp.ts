import { adaugaZile } from './desemnari';
import { parseMesaje } from './parser';
import type { Cursa, Rezervare } from './types';
import { getState, saveDesemnare } from './store';
import { useEffect, useState } from 'preact/hooks';

/** Un mesaj al dispecerului adus de scriptul care citește WhatsApp. */
export interface MesajWa {
  id: string;
  /** ISO UTC, când a fost trimis. */
  ora: string;
  /** Când a fost salvat sau modificat ultima oară (ms). */
  mod: number;
  sursa: 'dispecer' | 'lista';
  editat?: boolean;
  text: string;
}

const URL_IMPLICIT = 'http://127.0.0.1:8787';
const K_DUPA = 'borderin.wa.dupa';
const K_INCEPUT = 'borderin.wa.inceput';
const K_NOI = 'borderin.wa.noi';
const ZI = 24 * 3600_000;

const ws = (t: string) => t.replace(/\s+/g, ' ').trim();
const cifre = (t: string) => t.replace(/\D/g, '').slice(-9);

/** Mesajul e deja în aplicație (sau e despre o zi trecută) dacă toate rezervările din el există (același text, sau același telefon în aceeași zi). */
export function esteDeja(text: string, rezervari: Rezervare[], curse: Cursa[]): boolean {
  let extrase;
  try {
    extrase = parseMesaje(text).rezervari;
  } catch {
    return false;
  }
  if (!extrase.length) return false;
  const data = new Map(curse.map((c) => [c.id, c.data]));
  const azi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(new Date());
  return extrase.every((e) => {
    if (e.data && e.data < azi) return true; // cursă trecută: nu mai are rost în banner
    const tel = e.telefoane.map((t) => cifre(t.numar)).filter((x) => x.length >= 7);
    return rezervari.some(
      (r) =>
        (r.textOriginal && ws(r.textOriginal) === ws(e.textOriginal)) ||
        (e.data && data.get(r.cursaId) === e.data && r.telefoane.some((t) => tel.includes(cifre(t.numar)))),
    );
  });
}

/** Lista zilnică se scrie în ziua dinainte: ziua ei = data mesajului (ora României) + 1. */
export function zilaListei(oraIso: string): string {
  const azi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(new Date(oraIso));
  return adaugaZile(azi, 1);
}

function citeste<T>(cheie: string, implicit: T): T {
  try {
    const v = localStorage.getItem(cheie);
    return v === null ? implicit : (JSON.parse(v) as T);
  } catch {
    return implicit;
  }
}
function scrie(cheie: string, valoare: unknown) {
  try {
    localStorage.setItem(cheie, JSON.stringify(valoare));
  } catch {
    /* fără localStorage */
  }
}

export type StareSincronizare = { ok: boolean; la: number; mesaje: number; eroare?: string };
let stare: StareSincronizare | undefined;
const ascultatori = new Set<() => void>();
const anunta = () => ascultatori.forEach((l) => l());

/** Rezervările primite și neadăugate încă (rămân și după o repornire). */
export const rezervariNoi = (): MesajWa[] => citeste<MesajWa[]>(K_NOI, []);
export const ultimaStare = () => stare;

export function uita(ids: string[]): void {
  const s = new Set(ids);
  scrie(K_NOI, rezervariNoi().filter((m) => !s.has(m.id)));
  anunta();
}

/**
 * Ia mesajele noi de la scriptul local. Listele zilnice se salvează singure pe ziua lor; rezervările nu se adaugă în tăcere:
 * rămân într-un banner, ca să le confirmi (cu prețul) pe ecranul „Cursă nouă”. Rezervările mai vechi decât prima sincronizare se ignoră.
 */
export async function sincronizeaza(): Promise<StareSincronizare | undefined> {
  const { waUrl, waToken } = getState().setari;
  if (!waToken) return undefined;
  const acum = Date.now();
  const inceput = citeste<number>(K_INCEPUT, acum);
  if (localStorage.getItem(K_INCEPUT) === null) scrie(K_INCEPUT, inceput);
  const dupa = citeste<number>(K_DUPA, acum - 3 * ZI);
  try {
    const r = await fetch(`${(waUrl || URL_IMPLICIT).replace(/\/$/, '')}/mesaje?dupa=${dupa}`, {
      headers: { Authorization: `Bearer ${waToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw new Error(r.status === 401 ? 'Tokenul nu se potrivește.' : `Răspuns ${r.status}.`);
    const { mesaje } = (await r.json()) as { mesaje: MesajWa[] };
    let max = dupa;
    const { rezervari, curse } = getState();
    const noi = rezervariNoi().filter((m) => !esteDeja(m.text, rezervari, curse));
    for (const m of [...mesaje].sort((a, b) => a.mod - b.mod)) {
      max = Math.max(max, m.mod);
      if (m.sursa === 'lista') {
        await saveDesemnare(zilaListei(m.ora), m.text);
      } else if (m.mod >= inceput - 6 * 3600_000 && !esteDeja(m.text, rezervari, curse)) {
        const i = noi.findIndex((x) => x.id === m.id);
        if (i >= 0) noi[i] = m;
        else noi.push(m);
      }
    }
    scrie(K_NOI, noi);
    scrie(K_DUPA, max);
    stare = { ok: true, la: acum, mesaje: mesaje.length };
  } catch (e) {
    const nu = e instanceof TypeError || (e instanceof DOMException && e.name !== 'AbortError') ? 'Nu pot ajunge la scriptul WhatsApp (pornit? aceeași adresă?).' : undefined;
    stare = { ok: false, la: acum, mesaje: 0, eroare: nu ?? (e instanceof Error ? e.message : 'Eroare.') };
  }
  anunta();
  return stare;
}

/** Sincronizează la pornire, la revenirea în aplicație și din minut în minut cât e deschisă. */
export function useSincronizare(): void {
  useEffect(() => {
    sincronizeaza();
    const t = setInterval(sincronizeaza, 60_000);
    const v = () => document.visibilityState === 'visible' && sincronizeaza();
    document.addEventListener('visibilitychange', v);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', v);
    };
  }, []);
}

/** Reîmprospătează componenta când se schimbă rezervările noi sau starea. */
export function useRezervariNoi(): MesajWa[] {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    ascultatori.add(l);
    return () => void ascultatori.delete(l);
  }, []);
  return rezervariNoi();
}
