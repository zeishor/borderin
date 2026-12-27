const DB_NAME = 'borderin';
const DB_VERSION = 7;
export const STORES = ['curse', 'rezervari', 'masini', 'setari', 'bilete', 'deconturi', 'localitati', 'cheltuieli', 'desemnari'] as const;
export type StoreName = (typeof STORES)[number];
/** Magazii interne, care nu intră în backup: coada sincronizării cu serverul. */
const INTERNE = ['sincron'] as const;
type MagazieInterna = StoreName | (typeof INTERNE)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const s of [...STORES, ...INTERNE]) {
          if (!req.result.objectStoreNames.contains(s)) {
            req.result.createObjectStore(s, { keyPath: 'id' });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll<T>(store: MagazieInterna): Promise<T[]> {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>);
}

/** Rezolvă abia când tranzacția e încheiată (scrierea e durabilă), nu doar când cererea a reușit. */
function scrie(db: IDBDatabase, store: MagazieInterna, op: (s: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    op(tx.objectStore(store));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function get<T>(store: MagazieInterna, id: string): Promise<T | undefined> {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).get(id) as IDBRequest<T | undefined>);
}

/** Cine vrea să afle ce se scrie (sincronizarea cu serverul). Nu se apelează pentru scrierile aduse chiar de sincronizare. */
export type Scriere = { magazie: StoreName; id: string; sters: boolean };
let laScriere: ((s: Scriere) => void) | undefined;
export function ascultaScrieri(f: ((s: Scriere) => void) | undefined): void {
  laScriere = f;
}
const sincronizate = (s: MagazieInterna): s is StoreName => s !== 'sincron';

export async function put<T extends { id: string }>(store: MagazieInterna, value: T, optiuni?: { sincron?: boolean }): Promise<void> {
  await scrie(await open(), store, (s) => s.put(value));
  if (optiuni?.sincron !== false && sincronizate(store)) laScriere?.({ magazie: store, id: value.id, sters: false });
}

export async function remove(store: MagazieInterna, id: string, optiuni?: { sincron?: boolean }): Promise<void> {
  await scrie(await open(), store, (s) => s.delete(id));
  if (optiuni?.sincron !== false && sincronizate(store)) laScriere?.({ magazie: store, id, sters: true });
}
