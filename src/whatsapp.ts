import { adaugaZile } from './desemnari';
import { parseMesaje } from './parser';
import { aeroporturi, distantaKm, DURATA_IMPLICITA_MIN, durataZborMin, gasesteAeroport, gasesteAeroporturi } from './aeroporturi';
import type { Cursa, Rezervare } from './types';
import { getState, saveDesemnare, saveRezervare } from './store';
import { sincron } from './sincron';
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

/** Ce știe scriptul despre un zbor de retur (vezi tools/whatsapp-citire/zboruri.mjs). Orele sunt cele locale ale aeroportului. */
export interface InfoZbor {
  id: string;
  /** Când a verificat scriptul (ms). */
  la?: number;
  status: 'programat' | 'in-zbor' | 'aterizat' | 'anulat' | 'deviat' | 'incident' | 'necunoscut';
  plecat: boolean;
  /** YYYY-MM-DDTHH:MM */
  programat?: string;
  estimat?: string;
  /** Minute; pozitiv = întârziere. */
  intarziere?: number;
  sursa: string;
}

let infoZboruri = new Map<string, InfoZbor>();

/** Offsetul (ms) al fusului `zona` față de UTC la momentul `ms`. */
function offsetFus(ms: number, zona: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}

/** „2026-12-20” + „07:25” în ora aeroportului → ms UTC. */
export function msDinLocal(data: string, ora: string, zona = 'Europe/Budapest'): number {
  const [a, l, z] = data.split('-').map(Number);
  const [h, m] = ora.split(':').map(Number);
  const presupus = Date.UTC(a, l - 1, z, h, m);
  const o1 = offsetFus(presupus, zona);
  return presupus - offsetFus(presupus - o1, zona);
}

const codZbor = (z: string) => z.replace(/\s+/g, '').toUpperCase();
export const cheieZbor = (zbor: string, data: string) => `${codZbor(zbor)}|${data}`;

/** Rezervare de retur fără cod de zbor: scriptul îl caută în tabla de sosiri după aeroportul de plecare și ora aterizării. */
export interface CautareCod {
  rid: string;
  aterizareMs: number;
  aeroporturi: string[];
}

/** Zborurile de retur din jurul zilei de azi (ieri până poimâine) de dat scriptului, plus rezervările cărora le lipsește codul. */
export async function zboruriDeUrmarit(rezervari: Rezervare[], curse: Cursa[], acum = Date.now()) {
  const azi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(new Date(acum));
  const de = adaugaZile(azi, -1);
  const pana = adaugaZile(azi, 2);
  const zi = new Map(curse.map((c) => [c.id, c.data]));
  const lista: { zbor: string; data: string; aterizareMs: number; durataMin: number; sosire: string; oras?: string }[] = [];
  const faraCod: { rid: string; aterizareMs: number; oras: string }[] = [];
  /** Returul fără cod pe care nu-l putem căuta, cu motivul (doar pentru jurnalul scriptului). */
  const necautate: { motiv: string; oras?: string }[] = [];
  const vazute = new Set<string>();
  for (const r of rezervari) {
    const data = zi.get(r.cursaId);
    if (r.directie !== 'retur' || !data || data < de || data > pana) continue;
    if (!r.zbor) {
      // Ce a trecut deja (rezervările de ieri, zboruri aterizate de peste 6 ore) nu se mai caută și nu apare în jurnal.
      const aterizareMs = r.ora ? msDinLocal(data, r.ora) : undefined;
      if (aterizareMs != null ? aterizareMs < acum - 6 * 3600_000 : data < azi) continue;
      if (!r.ora) necautate.push({ motiv: 'fără oră' });
      else if (!r.orasZbor) necautate.push({ motiv: 'fără oraș' });
      else faraCod.push({ rid: r.id, aterizareMs: aterizareMs!, oras: r.orasZbor });
      continue;
    }
    if (!r.ora) continue;
    const zbor = codZbor(r.zbor);
    if (!/^[A-Z0-9]{2}\d{1,4}$/.test(zbor) || vazute.has(`${zbor}|${data}`)) continue;
    vazute.add(`${zbor}|${data}`);
    // La un cod găsit automat, ora programată a zborului poate diferi de cea din rezervare (orar schimbat): urmărim după ea.
    lista.push({ zbor, data, aterizareMs: msDinLocal(data, r.zborOraProgramata ?? r.ora), durataMin: DURATA_IMPLICITA_MIN, sosire: 'BUD', oras: r.orasZbor });
  }
  const cautari: CautareCod[] = [];
  if (lista.some((z) => z.oras) || faraCod.length) {
    const toate = await aeroporturi();
    const bud = gasesteAeroport(toate, 'BUD');
    for (const z of lista) {
      const origine = gasesteAeroport(toate, z.oras);
      if (bud && origine) z.durataMin = durataZborMin(distantaKm(origine, bud));
    }
    for (const c of faraCod) {
      const aeroporturiOras = gasesteAeroporturi(toate, c.oras).map((a) => a.iata);
      if (aeroporturiOras.length) cautari.push({ rid: c.rid, aterizareMs: c.aterizareMs, aeroporturi: aeroporturiOras });
      else necautate.push({ motiv: 'oraș necunoscut', oras: c.oras });
    }
  }
  return { zboruri: lista.map(({ oras: _oras, ...z }) => z), cautari, necautate };
}

/** Aplicația nu face cereri către API-ul de zboruri: dă scriptului lista și citește ce a aflat el. */
async function sincronizeazaZboruri(baza: string, token: string): Promise<void> {
  const { rezervari, curse } = getState();
  const { zboruri, cautari, necautate } = await zboruriDeUrmarit(rezervari, curse);
  const { aerodataboxCheie, aviationstackCheie } = getState().setari;
  // Cheile pleacă doar spre scriptul de pe acest telefon (127.0.0.1) și doar cele completate.
  const chei = { ...(aerodataboxCheie ? { aerodatabox: aerodataboxCheie } : {}), ...(aviationstackCheie ? { aviationstack: aviationstackCheie } : {}) };
  const r = await fetch(`${baza}/zboruri`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ zboruri, cautari, chei, necautate }),
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) return;
  const raspuns = (await r.json()) as { zboruri: InfoZbor[]; deduse?: CodDedus[]; sugestii?: SugestiiZbor[]; stari?: { rid: string; text: string }[] };
  infoZboruri = new Map(raspuns.zboruri.map((z) => [z.id, z]));
  await pastreazaInfoZboruri();
  await completeazaCoduri(raspuns.deduse ?? []);
  await salveazaSugestii(raspuns.sugestii ?? []);
  await salveazaStariCautare(raspuns.stari ?? []);
}

export interface SugestiiZbor {
  rid: string;
  zboruri: { zbor: string; de: string; programat?: string; diferenta: number; oras?: boolean }[];
}

/** Păstrează pe rezervare lista de zboruri posibile (doar la rezervările fără cod); o golește când nu mai e cazul. */
export async function salveazaSugestii(sugestii: SugestiiZbor[]): Promise<void> {
  const dupaRid = new Map(sugestii.map((s) => [s.rid, s.zboruri]));
  for (const r of getState().rezervari) {
    const noi = r.zbor && !r.zborIncert ? undefined : dupaRid.get(r.id)?.filter((z) => /^[A-Z0-9]{2}\d{1,4}$/.test(z.zbor) && /^[A-Z]{3}$/.test(z.de)).slice(0, 10).map((z) => ({ ...z, oras: z.oras ? true : undefined }));
    const vechi = r.zborSugestii;
    if (JSON.stringify(vechi ?? null) === JSON.stringify(noi?.length ? noi : null)) continue;
    if (!vechi && !noi?.length) continue;
    await saveRezervare({ ...r, zborSugestii: noi?.length ? noi : undefined });
  }
}

/** Păstrează pe rezervările fără cod ce a făcut scriptul cu căutarea (și curăță când rezervarea are cod). */
export async function salveazaStariCautare(stari: { rid: string; text: string }[]): Promise<void> {
  const dupaRid = new Map(stari.map((x) => [x.rid, String(x.text).slice(0, 300)]));
  for (const r of getState().rezervari) {
    const nou = r.zbor && !r.zborIncert ? undefined : dupaRid.get(r.id);
    if (r.zborCautare === nou) continue;
    await saveRezervare({ ...r, zborCautare: nou });
  }
}

/** Un cod găsit de script: `probabil` când ora zborului diferă mult de cea din rezervare; `programat` e „2026-12-20 21:50” (ora Budapestei). */
export interface CodDedus {
  rid: string;
  zbor: string;
  programat?: string;
  probabil?: boolean;
}

/** Completează codul de zbor găsit de script, doar la rezervările care încă nu au unul (niciodată peste ce ai scris tu). */
export async function completeazaCoduri(deduse: CodDedus[]): Promise<void> {
  for (const d of deduse) {
    const r = getState().rezervari.find((x) => x.id === d.rid);
    if (!r || r.zbor || !/^[A-Z0-9]{2}\d{1,4}$/.test(d.zbor)) continue;
    const ora = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(d.programat ?? '') ? d.programat!.slice(11, 16) : undefined;
    await saveRezervare({ ...r, zbor: d.zbor, zborDedus: true, zborIncert: d.probabil ? true : undefined, zborSugestii: d.probabil ? r.zborSugestii : undefined, zborOraProgramata: ora && ora !== r.ora ? ora : undefined });
  }
}

/** Scrie pe rezervări ultima stare primită, ca să rămână după ce scriptul nu mai urmărește zborul. */
async function pastreazaInfoZboruri(): Promise<void> {
  const { curse } = getState();
  for (const r of getState().rezervari) {
    if (r.directie !== 'retur' || !r.zbor) continue;
    const data = curse.find((c) => c.id === r.cursaId)?.data;
    const i = data ? infoZboruri.get(cheieZbor(r.zbor, data)) : undefined;
    if (!i) continue;
    const nou = { id: i.id, status: i.status, plecat: i.plecat, programat: i.programat, estimat: i.estimat, intarziere: i.intarziere, sursa: i.sursa };
    if (JSON.stringify(nou) === JSON.stringify(r.zborInfo)) continue;
    await saveRezervare({ ...r, zborInfo: nou });
  }
}

/** Informația despre zborul unei rezervări de retur, dacă scriptul a verificat-o. */
export function infoZborRezervare(r: Rezervare): InfoZbor | undefined {
  if (r.directie !== 'retur' || !r.zbor) return undefined;
  const data = getState().curse.find((c) => c.id === r.cursaId)?.data;
  if (!data) return undefined;
  const id = cheieZbor(r.zbor, data);
  // Starea de la script, iar dacă nu mai e (script oprit, zbor ieșit din urmărire), ultima păstrată pe rezervare.
  return infoZboruri.get(id) ?? (r.zborInfo?.id === id ? (r.zborInfo as InfoZbor) : undefined);
}

/** Cât de multă întârziere (minute) trece de „la timp”: sub prag chipul rămâne verde. */
export const PRAG_INTARZIERE_MIN = 10;

/** Orele zborurilor sunt cele locale ale aeroportului de retur (Budapesta); le comparăm ca text cu ora Budapestei de acum, minus 10 minute. */
function estimareDepasita(estimat: string, acum: number): boolean {
  const budapesta = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest', dateStyle: 'short', timeStyle: 'short' }).format(new Date(acum - 10 * 60_000));
  return estimat.replace(' ', 'T') < budapesta.replace(' ', 'T');
}

/**
 * Cum arată chipul cu codul de zbor: gri fără date (n-avem estimare), verde la timp sau mai devreme,
 * roșu la întârziere de cel puțin 10 minute, anulat sau deviat. `delta` e „+20” sau „−5”, doar când diferă de 0.
 */
export function stareChipZbor(i: InfoZbor | undefined, acum: number = Date.now()): { clasa: 'gri' | 'verde' | 'rosu'; delta?: string; titlu: string } {
  if (!i) return { clasa: 'gri', titlu: 'Fără date despre zbor' };
  if (i.status === 'anulat' || i.status === 'deviat' || i.status === 'incident') return { clasa: 'rosu', delta: i.status === 'anulat' ? 'anulat' : i.status === 'deviat' ? 'deviat' : undefined, titlu: `Zbor ${i.status} · ${i.sursa}` };
  if (!i.estimat || i.intarziere == null) return { clasa: 'gri', titlu: i.plecat ? 'Fără estimare încă' : 'Încă nu a plecat, fără estimare' };
  const ora = i.estimat.slice(11, 16);
  // Estimarea a trecut de peste 10 minute și avionul nu e confirmat aterizat (poate a fost deviat): nu mai spunem „aterizează”.
  if (i.status !== 'aterizat' && estimareDepasita(i.estimat, acum)) return { clasa: 'rosu', delta: 'neconfirmat', titlu: `Estimarea ${ora} a trecut, aterizarea nu e confirmată · ${i.sursa}` };
  const delta = i.intarziere === 0 ? undefined : i.intarziere > 0 ? `+${i.intarziere}` : `−${-i.intarziere}`;
  const verb = i.status === 'aterizat' ? 'Aterizat' : i.plecat ? 'Aterizează' : 'Estimare înainte de decolare:';
  return { clasa: i.intarziere >= PRAG_INTARZIERE_MIN ? 'rosu' : 'verde', delta, titlu: `${verb} ${ora}${delta ? ` (${delta} min)` : ''} · ${i.sursa}` };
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
    try {
      await sincronizeazaZboruri((waUrl || URL_IMPLICIT).replace(/\/$/, ''), waToken);
    } catch {
      /* scriptul vechi nu are încă /zboruri: restul merge */
    }
    scrie(K_NOI, noi);
    scrie(K_DUPA, max);
    stare = { ok: true, la: acum, mesaje: mesaje.length };
  } catch (e) {
    const nu = e instanceof TypeError || (e instanceof DOMException && e.name !== 'AbortError') ? 'Nu pot ajunge la server (ești intrat în cont? ai internet?).' : undefined;
    stare = { ok: false, la: acum, mesaje: 0, eroare: nu ?? (e instanceof Error ? e.message : 'Eroare.') };
  }
  anunta();
  return stare;
}

/** Sincronizează la pornire, la revenirea în aplicație și din minut în minut cât e deschisă. */
export function useSincronizare(): void {
  useEffect(() => {
    const tot = () => {
      void sincronizeaza();
      void sincron.sincronizeaza(); // datele aplicației, cu serverul (doar dacă ești intrat într-un cont)
    };
    tot();
    const t = setInterval(tot, 60_000);
    const v = () => document.visibilityState === 'visible' && tot();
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
