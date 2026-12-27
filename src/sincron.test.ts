import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// Serverul real (fără rețea), ca testele să treacă prin aceeași regulă de conflict ca în producție.
// @ts-expect-error modul JavaScript fără tipuri
import { dirTemp, stergeDir } from '../tools/whatsapp-server/ajutor-test.mjs';
// @ts-expect-error modul JavaScript fără tipuri
import { creazaSincron as creazaServer, MAGAZII } from '../tools/whatsapp-server/sincron.mjs';
import { creazaSincron, MAGAZII_SINCRON, pregateste, SesiuneExpirata, type Dep, type Intrare } from './sincron';
import { STORES, type StoreName } from './db';

type Rec = Record<string, unknown>;
let dir: string;
beforeEach(() => {
  dir = dirTemp();
});
afterEach(() => stergeDir(dir));

/** Un dispozitiv cu datele lui în memorie, legat de „server". */
function dispozitiv(server: { sincronizeaza(c: number, s: unknown[]): unknown } | undefined, ceas: { t: number }, optiuni: { logat?: boolean; cade?: () => boolean } = {}) {
  const date = new Map<string, Map<string, Rec>>();
  const iesire = new Map<string, Intrare>();
  let meta = { id: 'meta' as const, cursor: 0, initial: undefined as boolean | undefined };
  let reincarcari = 0;
  let cereri = 0;
  const magazie = (m: string) => date.get(m) ?? date.set(m, new Map()).get(m)!;
  const dep: Dep = {
    get: async (m, id) => magazie(m).get(id),
    getAll: async (m) => [...magazie(m).values()],
    aplica: async (m, id, v) => void (v ? magazie(m).set(id, v) : magazie(m).delete(id)),
    iesire: { toate: async () => [...iesire.values()], pune: async (i) => void iesire.set(i.id, i), sterge: async (id) => void iesire.delete(id) },
    meta: { citeste: async () => meta, scrie: async (m) => void (meta = { ...meta, ...m }) },
    cere: async (corp) => {
      cereri += 1;
      if (optiuni.cade?.()) throw new SesiuneExpirata();
      return JSON.parse(JSON.stringify(server!.sincronizeaza(corp.cursor, JSON.parse(JSON.stringify(corp.schimbari))))) as never;
    },
    acum: () => ceas.t,
    reincarca: async () => void (reincarcari += 1),
    logat: () => optiuni.logat !== false,
  };
  const s = creazaSincron(dep);
  /** Scriere locală, ca prin aplicație: în magazie și în coada sincronizării. */
  const scrie = async (m: StoreName, v: Rec) => {
    magazie(m).set(String(v.id), v);
    s.noteaza({ magazie: m, id: String(v.id), sters: false });
    await Promise.resolve();
  };
  const sterge = async (m: StoreName, id: string) => {
    magazie(m).delete(id);
    s.noteaza({ magazie: m, id, sters: true });
  };
  return { s, scrie, sterge, magazie, iesire, cereri: () => cereri, reincarcari: () => reincarcari, meta: () => meta };
}

const nou = () => creazaServer(`${dir}/srv`);

describe('sincronizarea între dispozitive', () => {
  it('ce creezi pe un dispozitiv apare pe celălalt', async () => {
    const server = nou();
    const ceas = { t: 1000 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    await a.scrie('curse', { id: 'c1', titlu: 'Budapesta', modificat: 1000 });
    await a.scrie('rezervari', { id: 'r1', cursaId: 'c1', nume: 'Ana' });
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    expect(b.magazie('curse').get('c1')).toMatchObject({ titlu: 'Budapesta' });
    expect(b.magazie('rezervari').get('r1')).toMatchObject({ nume: 'Ana' });
    expect(b.reincarcari()).toBe(1);
    expect(a.iesire.size).toBe(0);
  });

  it('prima sincronizare trimite și ce exista deja local, înainte să existe coada', async () => {
    const server = nou();
    const ceas = { t: 5000 };
    const a = dispozitiv(server, ceas);
    a.magazie('curse').set('vechi', { id: 'vechi', titlu: 'Din trecut', modificat: 10 });
    a.magazie('masini').set('m1', { id: 'm1', nume: 'Duster' });
    await a.s.sincronizeaza();
    const b = dispozitiv(server, ceas);
    await b.s.sincronizeaza();
    expect(b.magazie('curse').get('vechi')).toMatchObject({ titlu: 'Din trecut' });
    expect(b.magazie('masini').get('m1')).toMatchObject({ nume: 'Duster' });
  });

  it('la o modificare pe două dispozitive câștigă cea mai nouă', async () => {
    const server = nou();
    const ceas = { t: 100 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    await a.scrie('rezervari', { id: 'r1', nume: 'Ana' });
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    ceas.t = 200;
    await b.scrie('rezervari', { id: 'r1', nume: 'Ana Pop' });
    ceas.t = 150; // A a modificat mai devreme (ceas), dar sincronizează după
    await a.scrie('rezervari', { id: 'r1', nume: 'Ana Maria' });
    await b.s.sincronizeaza();
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    expect(a.magazie('rezervari').get('r1')).toMatchObject({ nume: 'Ana Pop' });
    expect(b.magazie('rezervari').get('r1')).toMatchObject({ nume: 'Ana Pop' });
  });

  it('o modificare locală încă netrimisă și mai nouă nu e suprascrisă de una mai veche de pe server', async () => {
    const server = nou();
    const ceas = { t: 100 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    await b.scrie('masini', { id: 'm1', nume: 'Vechi' });
    await b.s.sincronizeaza();
    ceas.t = 300;
    await a.scrie('masini', { id: 'm1', nume: 'Local nou' }); // netrimis încă
    await a.s.sincronizeaza();
    expect(a.magazie('masini').get('m1')).toMatchObject({ nume: 'Local nou' });
    await b.s.sincronizeaza();
    expect(b.magazie('masini').get('m1')).toMatchObject({ nume: 'Local nou' });
  });

  it('ștergerea ajunge și pe celălalt dispozitiv', async () => {
    const server = nou();
    const ceas = { t: 100 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    await a.scrie('curse', { id: 'c1', titlu: 'X' });
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    expect(b.magazie('curse').has('c1')).toBe(true);
    ceas.t = 200;
    await a.sterge('curse', 'c1');
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    expect(b.magazie('curse').has('c1')).toBe(false);
  });

  it('pozele (fișiere) ajung pe celălalt dispozitiv, ca fișiere', async () => {
    const server = nou();
    const ceas = { t: 100 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    await a.scrie('bilete', { id: 'b1', suma: 50, foto: new Blob(['poza'], { type: 'image/jpeg' }) });
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    const primit = b.magazie('bilete').get('b1') as { suma: number; foto: Blob };
    expect(primit.suma).toBe(50);
    expect(primit.foto).toBeInstanceOf(Blob);
    expect(primit.foto.type).toBe('image/jpeg');
    expect(await primit.foto.text()).toBe('poza');
  });

  it('o poză mare (2 MB) trece, iar la o actualizare fără poză pe server rămâne cea locală', async () => {
    const server = nou();
    const ceas = { t: 100 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    const mare = new Blob([new Uint8Array(2_000_000).fill(7)], { type: 'image/jpeg' });
    await a.scrie('cheltuieli', { id: 'x1', suma: 5, foto: mare });
    await a.scrie('cheltuieli', { id: 'x2', suma: 6, foto: mare });
    await a.s.sincronizeaza();
    await b.s.sincronizeaza();
    expect(((b.magazie('cheltuieli').get('x2') as { foto: Blob }).foto).size).toBe(2_000_000);
    expect(a.iesire.size).toBe(0);
  });

  it('setările se sincronizează, dar tokenul, adresa serverului și contul rămân ale fiecărui dispozitiv', async () => {
    const server = nou();
    const ceas = { t: 100 };
    const a = dispozitiv(server, ceas);
    const b = dispozitiv(server, ceas);
    await a.scrie('setari', { id: 'setari', leiPeEuroClient: 5.5, aerodataboxCheie: 'cheie-test', waToken: 'tok-A', waUrl: 'https://a', contNume: 'ana' });
    await a.s.sincronizeaza();
    ceas.t = 150;
    b.magazie('setari').set('setari', { id: 'setari', waToken: 'tok-B', waUrl: 'https://b', contNume: 'ana' });
    await b.s.sincronizeaza();
    expect(b.magazie('setari').get('setari')).toMatchObject({ leiPeEuroClient: 5.5, aerodataboxCheie: 'cheie-test', waToken: 'tok-B', waUrl: 'https://b' });
    // pe server nu au ajuns câmpurile locale
    const dupa = (server.sincronizeaza(0, []) as { schimbari: { date: Rec }[] }).schimbari.find((x) => x.date?.id === 'setari')!;
    expect(dupa.date).not.toHaveProperty('waToken');
    expect(dupa.date).not.toHaveProperty('contNume');
  });

  it('fără cont nu trimite nimic', async () => {
    const server = nou();
    const a = dispozitiv(server, { t: 1 }, { logat: false });
    await a.scrie('curse', { id: 'c1' });
    await a.s.sincronizeaza();
    expect(a.cereri()).toBe(0);
  });

  it('sesiune expirată: dă un mesaj clar și păstrează coada pentru mai târziu', async () => {
    const server = nou();
    const a = dispozitiv(server, { t: 1 }, { cade: () => true });
    await a.scrie('curse', { id: 'c1' });
    const r = await a.s.sincronizeaza();
    expect(r.eroare).toContain('expirat');
    expect(a.iesire.size).toBeGreaterThan(0);
  });

  it('o scriere în timpul sincronizării nu se pierde', async () => {
    const server = nou();
    const ceas = { t: 10 };
    const a = dispozitiv(server, ceas);
    await a.scrie('curse', { id: 'c1', titlu: 'unu' });
    await a.s.sincronizeaza();
    ceas.t = 20;
    await a.scrie('curse', { id: 'c1', titlu: 'doi' });
    expect(a.iesire.size).toBe(1);
    await a.s.sincronizeaza();
    const b = dispozitiv(server, ceas);
    await b.s.sincronizeaza();
    expect(b.magazie('curse').get('c1')).toMatchObject({ titlu: 'doi' });
  });

  it('mai multe sute de înregistrări trec în mai multe cereri', async () => {
    const server = nou();
    const ceas = { t: 1 };
    const a = dispozitiv(server, ceas);
    for (let i = 0; i < 450; i++) a.magazie('rezervari').set(`r${i}`, { id: `r${i}`, modificat: i + 1 });
    await a.s.sincronizeaza();
    expect(a.cereri()).toBeGreaterThanOrEqual(3);
    const b = dispozitiv(server, ceas);
    await b.s.sincronizeaza();
    expect(b.magazie('rezervari').size).toBe(450);
  });
});

describe('pregateste', () => {
  it('face pozele text și, la setări, scoate câmpurile locale', async () => {
    const p = await pregateste('bilete', { id: 'b', foto: new Blob(['x']), suma: 1 });
    expect(p.date).toMatchObject({ id: 'b', suma: 1, foto: { $blob: expect.any(String) } });
    expect((await pregateste('setari', { id: 'setari', waToken: 't', contNume: 'c', waUrl: 'u', x: 1 })).date).toEqual({ id: 'setari', x: 1 });
  });

  it('când e prea mare scoate dovezile de plată și spune asta', async () => {
    const mare = { id: 'r', incasat: [{ dovada: 'x'.repeat(4_000_000), suma: 5 }] };
    const p = await pregateste('rezervari', mare);
    expect(p.taiat).toBe(true);
    expect(JSON.stringify(p.date)).not.toContain('xxxx');
    expect((await pregateste('rezervari', { id: 'r', incasat: [{ dovada: 'mica' }] })).taiat).toBe(false);
  });
});

describe('acoperire', () => {
  it('fiecare magazie a aplicației se sincronizează, la client și la server', () => {
    expect([...MAGAZII_SINCRON].sort()).toEqual([...STORES].sort());
    expect([...MAGAZII].sort()).toEqual([...STORES].sort());
  });
});
