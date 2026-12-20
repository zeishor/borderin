import { getAll, put, STORES, type StoreName } from './db';
import { initStore } from './store';

const FORMAT = 'borderin-backup';

type Inreg = { id: string; foto?: Blob | string; orsCheie?: string; tomtomCheie?: string; mapboxCheie?: string; waToken?: string; aerodataboxCheie?: string; aviationstackCheie?: string };
type Fisier = { format: typeof FORMAT; versiune: 1; exportat: string; date: Record<string, Inreg[]> };

function inBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

async function dinBase64(s: string): Promise<Blob> {
  return (await fetch(s)).blob();
}

/** Toate datele din telefon, ca JSON (pozele biletelor ca data URL). */
export async function exporta(): Promise<Blob> {
  const date: Fisier['date'] = {};
  for (const s of STORES) {
    const lista = await getAll<Inreg>(s);
    date[s] = await Promise.all(
      lista.map(async (x) => (x.foto instanceof Blob ? { ...x, foto: await inBase64(x.foto) } : x)),
    );
    // Cheia serviciului de rute e secretă: fișierul de backup poate ajunge la altcineva.
    if (s === 'setari') date[s] = date[s].map(({ orsCheie: _, tomtomCheie: __, mapboxCheie: ___, waToken: ____, aerodataboxCheie: _____, aviationstackCheie: ______, ...x }) => x);
  }
  const fisier: Fisier = { format: FORMAT, versiune: 1, exportat: new Date().toISOString(), date };
  return new Blob([JSON.stringify(fisier)], { type: 'application/json' });
}

export function numeFisierBackup(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `borderin-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

/** Citește un fișier de backup și îl verifică, fără să scrie nimic. Aruncă o eroare cu mesaj clar. */
export function citesteBackup(text: string): Fisier {
  let f: Fisier;
  try {
    f = JSON.parse(text);
  } catch {
    throw new Error('Fișierul nu e un JSON valid.');
  }
  if (f?.format !== FORMAT || typeof f.date !== 'object' || f.date === null) {
    throw new Error('Nu e un fișier de backup Borderin.');
  }
  for (const s of STORES) {
    const lista = f.date[s];
    if (lista !== undefined && (!Array.isArray(lista) || lista.some((x) => !x || typeof x.id !== 'string'))) {
      throw new Error(`Datele „${s}” din fișier sunt stricate.`);
    }
  }
  return f;
}

/** Adaugă înregistrările din backup; cele cu același id se suprascriu, restul rămân. Întoarce câte s-au scris. */
export async function importa(f: Fisier): Promise<number> {
  let n = 0;
  for (const s of STORES) {
    for (const x of f.date[s] ?? []) {
      let val = typeof x.foto === 'string' ? { ...x, foto: await dinBase64(x.foto) } : x;
      if (s === 'setari') {
        // Backup-ul nu conține cheia de rute; o păstrez pe cea de pe telefon.
        const veche = (await getAll<Inreg>('setari')).find((y) => y.id === val.id);
        if (veche?.orsCheie) val = { orsCheie: veche.orsCheie, ...val };
        if (veche?.tomtomCheie) val = { tomtomCheie: veche.tomtomCheie, ...val };
        if (veche?.mapboxCheie) val = { mapboxCheie: veche.mapboxCheie, ...val };
        if (veche?.waToken) val = { waToken: veche.waToken, ...val };
        if (veche?.aerodataboxCheie) val = { aerodataboxCheie: veche.aerodataboxCheie, ...val };
        if (veche?.aviationstackCheie) val = { aviationstackCheie: veche.aviationstackCheie, ...val };
      }
      await put(s as StoreName, val);
      n++;
    }
  }
  await initStore();
  return n;
}

const CHEIE_BACKUP = 'borderin.ultimulBackup';
const CHEIE_AMANAT = 'borderin.backupAmanat';
const ZI = 24 * 60 * 60 * 1000;
const PRAG_ZILE = 7;

function citesteNumar(cheie: string): number | undefined {
  try {
    const n = Number(localStorage.getItem(cheie));
    return n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

function scrieNumar(cheie: string, valoare: number): void {
  try {
    localStorage.setItem(cheie, String(valoare));
  } catch {
    /* fără localStorage, doar nu se mai ține minte */
  }
}

/** Trebuie amintit backup-ul? Întoarce de câte zile n-ai mai făcut unul (`null` = niciodată), sau `undefined` dacă nu trebuie. */
export function amintireBackup(p: { areDate: boolean; ultim?: number; amanat?: number; acum: number }): { zile: number | null } | undefined {
  if (!p.areDate) return undefined;
  if (p.amanat !== undefined && p.amanat > p.acum) return undefined;
  if (p.ultim === undefined) return { zile: null };
  const zile = Math.floor((p.acum - p.ultim) / ZI);
  return zile >= PRAG_ZILE ? { zile } : undefined;
}

export function trebuieBackup(areDate: boolean, acum = Date.now()) {
  return amintireBackup({ areDate, ultim: citesteNumar(CHEIE_BACKUP), amanat: citesteNumar(CHEIE_AMANAT), acum });
}

/** „Mai târziu": nu mai amintește o zi. */
export function amanaBackup(acum = Date.now()): void {
  scrieNumar(CHEIE_AMANAT, acum + ZI);
}

function descarca(fisier: File): void {
  const url = URL.createObjectURL(fisier);
  const a = document.createElement('a');
  a.href = url;
  a.download = fisier.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function fisierBackup(): Promise<File> {
  return new File([await exporta()], numeFisierBackup(), { type: 'application/json' });
}

/** Descarcă backup-ul în telefon și ține minte când. */
export async function descarcaBackup(): Promise<void> {
  descarca(await fisierBackup());
  scrieNumar(CHEIE_BACKUP, Date.now());
}

/**
 * Trimite backup-ul prin meniul „Distribuie" al telefonului (Drive, email, WhatsApp către tine), ca să nu rămână doar în telefon.
 * Dacă telefonul nu poate, îl descarcă. Întoarce `false` dacă ai închis meniul fără să alegi nimic.
 */
export async function trimiteBackup(): Promise<boolean> {
  const fisier = await fisierBackup();
  if (navigator.canShare?.({ files: [fisier] })) {
    try {
      await navigator.share({ files: [fisier], title: 'Backup Borderin' });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      descarca(fisier);
    }
  } else {
    descarca(fisier);
  }
  scrieNumar(CHEIE_BACKUP, Date.now());
  return true;
}
