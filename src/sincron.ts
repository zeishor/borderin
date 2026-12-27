import { useEffect, useState } from 'preact/hooks';
import { ascultaScrieri, get, getAll, put, remove, type Scriere, type StoreName } from './db';
import { getState, initStore, saveSetari } from './store';

/**
 * Sincronizarea datelor cu serverul Borderin: curse, rezervări, mașini, bilete, deconturi, cheltuieli, desemnări și setări
 * ajung pe server și de acolo pe celelalte dispozitive ale aceluiași cont.
 * Fiecare scriere locală intră într-o coadă; sincronizarea o trimite și aduce ce s-a schimbat pe server.
 * La conflict, câștigă modificarea cea mai nouă a fiecărei înregistrări (după ceasul dispozitivului care a făcut-o).
 * Pozele biletelor și ale bonurilor pleacă și ele, încadrate în înregistrarea lor.
 */

export const MAGAZII_SINCRON: StoreName[] = ['curse', 'rezervari', 'masini', 'setari', 'bilete', 'deconturi', 'localitati', 'cheltuieli', 'desemnari'];
/** Câmpuri ale setărilor care țin de dispozitiv sau de intrarea în cont: nu pleacă pe server și nu se suprascriu din el. */
const CAMPURI_LOCALE = ['waToken', 'waUrl', 'contNume'];
const LOT = 200;
const MAX_BYTES = 3_900_000;
/** Cât are voie să încapă într-o cerere (pozele fac înregistrările mari). */
const MAX_CERERE = 3_000_000;
const PAUZA_DUPA_SCRIERE_MS = 4000;

export interface Intrare {
  id: string; // o/<magazie>/<id>
  magazie: StoreName;
  rid: string;
  t: number;
  sters: boolean;
}
interface Meta {
  id: 'meta';
  cursor: number;
  initial?: boolean;
}
export interface StareSincron {
  activ: boolean;
  ultima?: number;
  eroare?: string;
  avertisment?: string;
  asteptare: number;
}
interface Schimbare {
  magazie: StoreName;
  id: string;
  t: number;
  sters?: boolean;
  date?: Record<string, unknown>;
}
type Raspuns = { cursor: number; mai: boolean; acceptate: number; respinse: number; schimbari: Schimbare[] };

export interface Dep {
  get(magazie: StoreName, id: string): Promise<Record<string, unknown> | undefined>;
  getAll(magazie: StoreName): Promise<Record<string, unknown>[]>;
  /** Scrie/șterge o înregistrare adusă de pe server (nu intră în coadă). */
  aplica(magazie: StoreName, id: string, date: Record<string, unknown> | undefined): Promise<void>;
  iesire: { toate(): Promise<Intrare[]>; pune(i: Intrare): Promise<void>; sterge(id: string): Promise<void> };
  meta: { citeste(): Promise<Meta>; scrie(m: Meta): Promise<void> };
  cere(corp: { cursor: number; schimbari: Schimbare[] }): Promise<Raspuns>;
  acum(): number;
  reincarca(): Promise<void>;
  logat(): boolean;
}

export class SesiuneExpirata extends Error {}

const idIesire = (magazie: string, id: string) => `o/${magazie}/${id}`;

/** Un fișier (poză) în înregistrare, ca text: `{ $blob: base64, tip }`. */
interface BlobText {
  $blob: string;
  tip: string;
}
const esteBlobText = (v: unknown): v is BlobText => typeof v === 'object' && v !== null && typeof (v as BlobText).$blob === 'string';

export async function blobInText(b: Blob): Promise<BlobText> {
  const octeti = new Uint8Array(await b.arrayBuffer());
  let t = '';
  for (let i = 0; i < octeti.length; i += 0x8000) t += String.fromCharCode(...octeti.subarray(i, i + 0x8000));
  return { $blob: btoa(t), tip: b.type };
}
export function blobDinText(v: BlobText): Blob {
  const t = atob(v.$blob);
  const octeti = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) octeti[i] = t.charCodeAt(i);
  return new Blob([octeti], { type: v.tip });
}

/** Poza devine text; la setări dispar câmpurile locale. Prea mare pentru server → fără dovezile de plată, apoi fără poze. */
export async function pregateste(magazie: StoreName, date: Record<string, unknown>): Promise<{ date: Record<string, unknown>; taiat: boolean }> {
  const curat: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(date)) {
    if (magazie === 'setari' && CAMPURI_LOCALE.includes(k)) continue;
    curat[k] = v instanceof Blob ? await blobInText(v) : v;
  }
  if (JSON.stringify(curat).length <= MAX_BYTES) return { date: curat, taiat: false };
  const faraDovezi = JSON.parse(JSON.stringify(curat, (k, v) => (k === 'dovada' ? undefined : v))) as Record<string, unknown>;
  if (JSON.stringify(faraDovezi).length <= MAX_BYTES) return { date: faraDovezi, taiat: true };
  for (const k of Object.keys(faraDovezi)) if (esteBlobText(faraDovezi[k])) delete faraDovezi[k];
  return { date: faraDovezi, taiat: true };
}

export function creazaSincron(dep: Dep) {
  let stare: StareSincron = { activ: false, asteptare: 0 };
  const ascultatori = new Set<() => void>();
  const anunta = () => ascultatori.forEach((l) => l());
  const seteaza = (p: Partial<StareSincron>) => {
    stare = { ...stare, ...p };
    anunta();
  };
  let lant: Promise<unknown> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ruleaza = false;

  /** O scriere locală: intră în coadă cu ora ei. Scrierile se pun una după alta, ca ultima să rămână ultima. */
  function noteaza(s: Scriere) {
    const t = dep.acum();
    lant = lant.then(() => dep.iesire.pune({ id: idIesire(s.magazie, s.id), magazie: s.magazie, rid: s.id, t, sters: s.sters })).then(
      async () => {
        seteaza({ asteptare: (await dep.iesire.toate()).length });
        programeaza();
      },
      () => undefined,
    );
  }

  function programeaza() {
    if (!dep.logat()) return;
    clearTimeout(timer);
    timer = setTimeout(() => void sincronizeaza(), PAUZA_DUPA_SCRIERE_MS);
  }

  /** Prima sincronizare a dispozitivului: tot ce are local intră în coadă (ora veche pentru ce n-are dată, ca serverul să câștige dacă are mai nou). */
  async function marcheazaTot() {
    const exista = new Set((await dep.iesire.toate()).map((i) => i.id));
    for (const magazie of MAGAZII_SINCRON) {
      for (const r of await dep.getAll(magazie)) {
        const rid = String(r.id);
        const t = magazie === 'setari' ? 1 : Number(r.modificat ?? r.creat ?? 1) || 1;
        if (!exista.has(idIesire(magazie, rid))) await dep.iesire.pune({ id: idIesire(magazie, rid), magazie, rid, t, sters: false });
      }
    }
  }

  async function aplicaDinServer(c: Schimbare, iesire: Intrare[]): Promise<boolean> {
    const asteapta = iesire.find((i) => i.magazie === c.magazie && i.rid === c.id);
    // O modificare locală mai nouă decât cea de pe server rămâne și pleacă la următoarea trimitere.
    if (asteapta && asteapta.t >= c.t) return false;
    if (asteapta) await dep.iesire.sterge(asteapta.id);
    if (c.sters) {
      await dep.aplica(c.magazie, c.id, undefined);
      return true;
    }
    const local = await dep.get(c.magazie, c.id);
    let valoare: Record<string, unknown> = { ...(c.date ?? {}), id: c.id };
    for (const [k, v] of Object.entries(valoare)) if (esteBlobText(v)) valoare[k] = blobDinText(v);
    // Câmpurile locale (setări) rămân cele de aici; o poză care n-a ajuns pe server (prea mare) rămâne și ea.
    if (c.magazie === 'setari' && local) for (const k of CAMPURI_LOCALE) if (k in local) valoare[k] = local[k];
    if (local) for (const [k, v] of Object.entries(local)) if (v instanceof Blob && !(valoare[k] instanceof Blob)) valoare = { ...valoare, [k]: v };
    await dep.aplica(c.magazie, c.id, valoare);
    return true;
  }

  async function sincronizeaza(): Promise<StareSincron> {
    if (!dep.logat() || ruleaza) return stare;
    ruleaza = true;
    seteaza({ activ: true, eroare: undefined });
    try {
      await lant;
      let meta = await dep.meta.citeste();
      if (!meta.initial) {
        await marcheazaTot();
        meta = { ...meta, initial: true };
        await dep.meta.scrie(meta);
      }
      let cursor = meta.cursor;
      let schimbat = false;
      let taiat = false;
      let respinse = 0;
      for (let tura = 0; tura < 200; tura++) {
        const iesire = (await dep.iesire.toate()).sort((a, b) => a.t - b.t);
        const lot: Intrare[] = [];
        const schimbari: Schimbare[] = [];
        let octeti = 0;
        for (const i of iesire.slice(0, LOT)) {
          if (octeti > MAX_CERERE) break;
          lot.push(i);
          const rec = i.sters ? undefined : await dep.get(i.magazie, i.rid);
          if (!rec) schimbari.push({ magazie: i.magazie, id: i.rid, t: i.t, sters: true });
          else {
            const p = await pregateste(i.magazie, rec);
            taiat ||= p.taiat;
            octeti += JSON.stringify(p.date).length;
            schimbari.push({ magazie: i.magazie, id: i.rid, t: i.t, date: p.date });
          }
        }
        const r = await dep.cere({ cursor, schimbari });
        respinse += r.respinse;
        // Ce s-a trimis iese din coadă, dacă între timp nu s-a mai modificat.
        const acum = await dep.iesire.toate();
        for (const i of lot) {
          const curenta = acum.find((x) => x.id === i.id);
          if (curenta && curenta.t === i.t) await dep.iesire.sterge(i.id);
        }
        const dupaTrimitere = await dep.iesire.toate();
        for (const c of r.schimbari) schimbat = (await aplicaDinServer(c, dupaTrimitere)) || schimbat;
        cursor = r.cursor;
        await dep.meta.scrie({ ...meta, cursor });
        if (!r.mai && iesire.length <= lot.length) break;
      }
      if (schimbat) await dep.reincarca();
      seteaza({
        activ: false,
        ultima: dep.acum(),
        eroare: undefined,
        avertisment: respinse || taiat ? `${respinse ? `${respinse} înregistrări nu au fost primite de server. ` : ''}${taiat ? 'Unele dovezi de plată sunt prea mari și au rămas doar pe acest dispozitiv.' : ''}`.trim() : undefined,
        asteptare: (await dep.iesire.toate()).length,
      });
    } catch (e) {
      seteaza({
        activ: false,
        eroare: e instanceof SesiuneExpirata ? 'Sesiunea a expirat. Intră din nou în cont (Setări → Automatizări).' : e instanceof TypeError ? 'Nu pot ajunge la server.' : e instanceof Error ? e.message : 'Eroare la sincronizare.',
      });
    } finally {
      ruleaza = false;
    }
    return stare;
  }

  return {
    noteaza,
    sincronizeaza,
    stare: () => stare,
    aboneaza(l: () => void) {
      ascultatori.add(l);
      return () => void ascultatori.delete(l);
    },
  };
}

// ---- Legătura cu aplicația reală ----
const depReal: Dep = {
  get: (m, id) => get<Record<string, unknown>>(m, id),
  getAll: (m) => getAll<Record<string, unknown>>(m),
  aplica: async (m, id, date) => {
    if (date) await put(m, date as { id: string }, { sincron: false });
    else await remove(m, id, { sincron: false });
  },
  iesire: {
    toate: async () => (await getAll<Intrare>('sincron')).filter((x) => x.id.startsWith('o/')),
    pune: (i) => put('sincron', i, { sincron: false }),
    sterge: (id) => remove('sincron', id, { sincron: false }),
  },
  meta: {
    citeste: async () => (await get<Meta>('sincron', 'meta')) ?? { id: 'meta', cursor: 0 },
    scrie: (m) => put('sincron', m, { sincron: false }),
  },
  cere: async (corp) => {
    const { waUrl, waToken } = getState().setari;
    const r = await fetch(`${(waUrl ?? '').replace(/\/$/, '')}/sincron`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${waToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corp),
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 401) throw new SesiuneExpirata();
    if (!r.ok) throw new Error(`Serverul a răspuns ${r.status}.`);
    return (await r.json()) as Raspuns;
  },
  acum: () => Date.now(),
  reincarca: () => initStore(),
  // Doar cine a intrat într-un cont (nu folosește scriptul de pe telefon) trimite date.
  logat: () => Boolean(getState().setari.contNume && getState().setari.waToken && getState().setari.waUrl),
};

export const sincron = creazaSincron(depReal);

/** Se apelează o dată, după încărcarea datelor: de acum fiecare scriere locală intră în coada sincronizării. */
export function pornesteSincron(): void {
  ascultaScrieri((s) => sincron.noteaza(s));
}

export function useStareSincron(): StareSincron {
  const [, tick] = useState(0);
  useEffect(() => sincron.aboneaza(() => tick((n) => n + 1)), []);
  return sincron.stare();
}

export const URL_SERVER_IMPLICIT = 'https://borderin-0489.duckdns.org';

/** Intră în cont sau își creează unul (cu cod de invitație): serverul dă un token pentru acest dispozitiv, folosit și pentru mesajele WhatsApp. */
export async function intraInCont(adresa: string, utilizator: string, parola: string, cod?: string): Promise<string | undefined> {
  const url = (adresa || URL_SERVER_IMPLICIT).trim().replace(/\/$/, '');
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) return 'Adresa serverului trebuie să înceapă cu https://.';
  try {
    const r = await fetch(`${url}${cod ? '/inregistrare' : '/login'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utilizator, parola, cod, dispozitiv: navigator.userAgent.slice(0, 50) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status === 401) return 'Nume sau parolă greșite.';
    if (r.status === 403) return 'Cod de invitație greșit sau expirat.';
    if (r.status === 429) return 'Prea multe încercări. Așteaptă un minut.';
    if (r.status === 400) return ((await r.json().catch(() => ({}))) as { eroare?: string }).eroare ?? 'Date invalide.';
    if (!r.ok) return `Serverul a răspuns ${r.status}.`;
    const { token } = (await r.json()) as { token: string };
    await saveSetari({ ...getState().setari, waUrl: url, waToken: token, contNume: utilizator.trim().toLowerCase() });
    void sincron.sincronizeaza();
    return undefined;
  } catch {
    return 'Nu pot ajunge la server.';
  }
}

/** Iese din cont pe acest dispozitiv: datele rămân aici, dar nu se mai sincronizează. */
export async function iesiDinCont(): Promise<void> {
  const { waUrl, waToken } = getState().setari;
  try {
    if (waUrl && waToken) await fetch(`${waUrl.replace(/\/$/, '')}/logout`, { method: 'POST', headers: { Authorization: `Bearer ${waToken}` }, signal: AbortSignal.timeout(8000) });
  } catch {
    /* ieșim oricum de pe acest dispozitiv */
  }
  const { waToken: _t, waUrl: _u, contNume: _c, ...rest } = getState().setari;
  await saveSetari(rest);
  for (const i of await depReal.iesire.toate()) await depReal.iesire.sterge(i.id);
  await depReal.meta.scrie({ id: 'meta', cursor: 0 });
}
