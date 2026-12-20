#!/data/data/com.termux/files/usr/bin/bash
# Borderin: citirea WhatsApp în Termux, dintr-un singur fișier (generat de tools/whatsapp-citire/genereaza-instalator.mjs).
# Rulare:  curl -fsSL https://zeishor.github.io/borderin/termux/instaleaza.sh | bash
set -e
DIR="$HOME/borderin-wa"
pas() { printf '\n== %s ==\n' "$1"; }

pas "1/5 Node.js"
if [ -z "$FARA_PKG" ] && command -v pkg >/dev/null 2>&1; then
  pkg update -y && pkg install -y nodejs
fi
command -v node >/dev/null || { echo "Node.js lipsește."; exit 1; }
VER=$(node -p "process.versions.node.split('.')[0]")
[ "$VER" -ge 20 ] || { echo "Node $VER e prea vechi (trebuie 20 sau mai nou)."; exit 1; }

pas "2/5 Fișierele scriptului în $DIR"
mkdir -p "$DIR/mesaje"
cd "$DIR"
cat > package.json <<'BORDERIN_PKG_SFARSIT'
{
  "name": "borderin-whatsapp-citire",
  "private": true,
  "type": "module",
  "description": "Schiță: citește (doar citește) mesajele dispecerului din WhatsApp și le salvează local. Neoficial, vezi README.",
  "scripts": {
    "grupuri": "node citeste.mjs grupuri",
    "asculta": "node citeste.mjs asculta"
  },
  "dependencies": {
    "@whiskeysockets/baileys": "latest",
    "qrcode-terminal": "^0.12.0"
  }
}
BORDERIN_PKG_SFARSIT
cat > citeste.mjs <<'BORDERIN_JS_SFARSIT'
// Schiță: se conectează la WhatsApp ca „dispozitiv conectat" și SALVEAZĂ mesajele din UN singur chat (al dispecerului).
// Nu trimite nimic, nu marchează nimic ca citit, nu atinge celelalte conversații.
//
//   node citeste.mjs grupuri            → afișează grupurile tale cu id-ul lor (ca să-l alegi pe al dispecerului)
//   DISPECER=<id sau număr> node citeste.mjs asculta  → scrie mesajele noi din acel chat în mesaje/mesaje.jsonl și mesaje/ultimele.txt
//
// DISPECER poate fi un grup (…@g.us) sau, pentru o conversație directă, doar numărul cu prefix, fără + și fără spații (ex. 40712345678).
// În conversațiile directe WhatsApp folosește uneori un id alternativ (@lid): se potrivește și după cel cu număr (remoteJidAlt).
import makeWASocket, { DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { creazaUrmaritor } from './zboruri.mjs';

const mod = process.argv[2];
// DISPECER din mediu, sau din mesaje/dispecer-id.txt (id-ul @lid găsit din istoric; fișierul rămâne doar local).
let DISPECER = process.env.DISPECER ?? (existsSync('mesaje/dispecer-id.txt') ? readFileSync('mesaje/dispecer-id.txt', 'utf8').trim() : undefined);
if (mod !== 'grupuri' && mod !== 'asculta') {
  console.log('Folosire: node citeste.mjs grupuri | DISPECER=<id> node citeste.mjs asculta');
  process.exit(1);
}
if (mod === 'asculta' && !DISPECER && process.env.ISTORIC !== '1') {
  console.log('Nu știu încă chatul dispecerului. Pornește o dată cu ISTORIC=1 (după conectare îl găsesc singur din istoric) sau pune DISPECER=<id>.');
  process.exit(1);
}

// Grupul cu lista zilnică a dispecerului (SIMPLICITY): id din LISTA sau din mesaje/lista-id.txt (doar local).
let LISTA = process.env.LISTA ?? (existsSync('mesaje/lista-id.txt') ? readFileSync('mesaje/lista-id.txt', 'utf8').trim() : undefined);
const cifre = (jid) => (jid ?? '').split('@')[0].split(':')[0];
const esteDispecer = (key) =>
  !!DISPECER &&
  (DISPECER.includes('@') ? key.remoteJid === DISPECER : [key.remoteJid, key.remoteJidAlt].some((j) => j && cifre(j) === DISPECER.replace(/\D/g, '')));
let ignorate = 0;

const ORE_RECENTE = Number(process.env.ORE ?? 12); // câte ore înapoi intră în ultimele.txt
// Pentru teste (ex. un grup făcut de tine): MESAJE_DIR=test-mesaje separă fișierul de date reale, iar TESTEAZA=1 acceptă și mesajele tale.
const DIR_MESAJE = process.env.MESAJE_DIR ?? 'mesaje';
const FISIER = `${DIR_MESAJE}/mesaje.jsonl`;
mkdirSync(DIR_MESAJE, { recursive: true });
const vazute = new Set(existsSync(FISIER) ? readFileSync(FISIER, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id) : []);

/** Textul unui mesaj, indiferent de formă (simplu, text lung, imagine cu descriere). */
function text(m) {
  const p = m.message?.protocolMessage;
  const x = m.message?.editedMessage?.message ?? p?.editedMessage ?? m.message;
  return x?.conversation ?? x?.extendedTextMessage?.text ?? x?.imageMessage?.caption ?? x?.videoMessage?.caption ?? undefined;
}

/** Fișier ușor de copiat în Borderin: rezervările din ultimele ore, separate prin rând gol. */
function scrieUltimele(toate) {
  const prag = Date.now() - ORE_RECENTE * 3600_000;
  writeFileSync(`${DIR_MESAJE}/ultimele.txt`, toate.filter((x) => x.sursa !== 'lista' && Date.parse(x.ora) > prag).map((x) => x.text).join('\n\n'));
}

/** Salvează un mesaj dacă e de la dispecer, nou și are text. */
function prelucreaza(m, tip, textNou) {
  if (m.key.fromMe && process.env.TESTEAZA !== '1') return;
  const sursa = LISTA && m.key.remoteJid === LISTA ? 'lista' : esteDispecer(m.key) ? 'dispecer' : undefined;
  if (!sursa) {
    if (tip !== 'istoric' && ++ignorate % 20 === 1) console.log(`(am ignorat ${ignorate} mesaje din alte chaturi)`);
    return;
  }
  const t = textNou ?? text(m);
  const id = m.key.id;
  if (!t) return;
  if (textNou) {
    // Mesaj editat: înlocuiește textul vechi (dacă îl avem), altfel îl adaugă ca mesaj nou.
    const toate = readFileSync(FISIER, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const vechi = toate.find((x) => x.id === id);
    if (vechi) {
      if (vechi.text === t) return;
      vechi.text = t;
      vechi.editat = true;
      vechi.mod = Date.now();
      writeFileSync(FISIER, toate.map((x) => JSON.stringify(x)).join('\n') + '\n');
      scrieUltimele(toate);
      console.log(`[${new Date().toISOString()}] mesaj editat (${sursa}, ${t.length} caractere)`);
      return;
    }
  } else if (vazute.has(id)) return;
  vazute.add(id);
  const ora = new Date(Number(m.messageTimestamp) * 1000).toISOString();
  appendFileSync(FISIER, JSON.stringify({ id, ora, mod: Date.now(), tip, sursa, autor: m.pushName ?? m.key.participant, text: t }) + '\n');
  scrieUltimele(readFileSync(FISIER, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  console.log(`[${ora}] mesaj salvat (${sursa}, ${t.length} caractere, ${tip})`);
}

let cerutCod = false;

// ---- Server local: aplicația Borderin citește de aici mesajele (doar rezervări și liste, doar cu token) ----
const PORT = Number(process.env.PORT ?? 8787);
const ORIGINI = (process.env.ORIGINI ?? 'https://zeishor.github.io,http://localhost:5173').split(',');
const FISIER_TOKEN = `${DIR_MESAJE}/token.txt`;
const TOKEN = existsSync(FISIER_TOKEN) ? readFileSync(FISIER_TOKEN, 'utf8').trim() : randomBytes(18).toString('base64url');
if (!existsSync(FISIER_TOKEN)) writeFileSync(FISIER_TOKEN, TOKEN + '\n');

// Ce părăsește scriptul: rezervările dispecerului (câmpuri cu tab și o dată) și listele zilnice (mai multe numere de mașină ZBO).
// Discuțiile obișnuite nu ies niciodată de aici.
const esteRezervare = (t) => /\t/.test(t) && /\d{4}-\d{2}-\d{2}/.test(t);
const esteLista = (t) => (t.match(/\d{1,3}\s*ZBO/gi) ?? []).length >= 2;

function mesajeDupa(dupa) {
  if (!existsSync(FISIER)) return [];
  return readFileSync(FISIER, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .map((x) => ({ ...x, mod: x.mod ?? Date.parse(x.ora) }))
    .filter((x) => x.mod > dupa && (x.sursa === 'lista' ? esteLista(x.text) : esteRezervare(x.text)))
    .map((x) => ({ id: x.id, ora: x.ora, mod: x.mod, sursa: x.sursa === 'lista' ? 'lista' : 'dispecer', editat: Boolean(x.editat), text: x.text }));
}



// Zborurile de retur: aplicația trimite lista, scriptul întreabă API-ul doar după decolare (vezi zboruri.mjs).
const urmaritor = creazaUrmaritor({
  dir: DIR_MESAJE,
  notifica: (titlu, text) => execFile('termux-notification', ['--title', titlu, '--content', text, '--id', `zbor-${titlu}`], () => {}), // fără Termux:API nu face nimic
});

let ultimulRezumat = '';
/** O linie în jurnal doar când se schimbă ce urmărim, ca să se vadă că aplicația a trimis lista. */
function noteazaRezumat() {
  const r = urmaritor.rezumat();
  const ora = (ms) => new Date(ms).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
  const linie = `Zboruri de urmărit: ${r.zboruri}${r.prima ? `, prima verificare la ${ora(r.prima)}` : ''}; rezervări fără cod: ${r.faraCod}; chei: AeroDataBox ${r.aerodatabox ? 'da' : 'NU'}, AviationStack ${r.aviationstack ? 'da' : 'NU'}.`;
  const detalii = process.env.VERBOS !== '0' ? urmaritor.detalii() : [];
  const tot = [linie, ...detalii].join('\n');
  if (tot !== ultimulRezumat) console.log((ultimulRezumat = tot));
}

function citesteCorp(req) {
  return new Promise((ok, nu) => {
    let t = '';
    req.on('data', (c) => {
      t += c;
      if (t.length > 100_000) req.destroy();
    });
    req.on('end', () => ok(t));
    req.on('error', nu);
  });
}

function pornesteServer() {
  urmaritor.porneste();
  const srv = http.createServer((req, res) => {
    const origine = req.headers.origin;
    if (origine && ORIGINI.includes(origine)) {
      res.setHeader('Access-Control-Allow-Origin', origine);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return res.writeHead(401).end('token');
    if (url.pathname === '/zboruri') {
      if (req.method === 'POST') {
        citesteCorp(req)
          .then((t) => (({ zboruri, cautari, chei, necautate }) => (urmaritor.seteazaChei(chei), urmaritor.seteaza(zboruri ?? []), urmaritor.seteazaCautari(cautari ?? []), urmaritor.seteazaNecautate(necautate)))(JSON.parse(t)))
          .then(() => (noteazaRezumat(), res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ zboruri: urmaritor.rezultate(), deduse: urmaritor.deduse(), sugestii: urmaritor.sugestii(), stari: urmaritor.stari() }))))
          .catch((e) => (console.log(`Zboruri: cererea din aplicație a eșuat (${e?.message ?? e}).`), res.writeHead(400).end('corp')));
        return;
      }
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ zboruri: urmaritor.rezultate(), deduse: urmaritor.deduse(), sugestii: urmaritor.sugestii(), stari: urmaritor.stari() }));
    }
    if (url.pathname !== '/mesaje') return res.writeHead(404).end();
    const dupa = Number(url.searchParams.get('dupa') ?? 0);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ mesaje: mesajeDupa(dupa) }));
  });
  // Doar de pe acest dispozitiv: nimeni din rețea nu poate cere mesajele.
  srv.listen(PORT, '127.0.0.1', () => console.log(`Server local pe http://127.0.0.1:${PORT} (token în ${FISIER_TOKEN}).`));
  srv.on('error', (e) => console.log('Serverul local nu a pornit:', e.message));
}

// ---- Găsirea chaturilor din istoric: dispecerul = conversația directă cu cele mai multe rezervări, lista = grupul cu cele mai multe liste ----
const istoric = [];
function gasesteChaturi() {
  let schimbat = false;
  const numara = (grup, potrivire) => {
    const c = new Map();
    for (const m of istoric) {
      const j = m.key.remoteJid;
      if (!j || m.key.fromMe || j.endsWith('@g.us') !== grup) continue;
      const t = text(m);
      if (t && potrivire(t)) c.set(j, (c.get(j) ?? 0) + 1);
    }
    const [top] = [...c.entries()].sort((a, b) => b[1] - a[1]);
    return top && top[1] >= 3 ? top[0] : undefined;
  };
  if (!process.env.DISPECER) {
    const d = numara(false, esteRezervare);
    if (d && d !== DISPECER) {
      DISPECER = d;
      writeFileSync('mesaje/dispecer-id.txt', d + '\n');
      schimbat = true;
    }
  }
  if (!process.env.LISTA) {
    const l = numara(true, esteLista);
    if (l && l !== LISTA) {
      LISTA = l;
      writeFileSync('mesaje/lista-id.txt', l + '\n');
      schimbat = true;
    }
  }
  return schimbat;
}

let serverPornit = false;

async function porneste() {
  const { state, saveCreds } = await useMultiFileAuthState('sesiune'); // ATENȚIE: conține cheile contului, nu o urca nicăieri
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version,
    auth: state,
    syncFullHistory: process.env.ISTORIC === '1', // istoricul se cere doar la prima conectare, cu ISTORIC=1
    markOnlineOnConnect: false, // telefonul continuă să primească notificări
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && process.env.NUMAR && !sock.authState.creds.registered) {
      // Fără QR (ex. pe același telefon): cod de asociere. NUMAR = numărul TĂU, cu prefix, fără + și fără spații.
      if (!cerutCod) {
        cerutCod = true;
        try {
          const cod = await sock.requestPairingCode(process.env.NUMAR.replace(/\D/g, ''));
          console.log(`Cod de asociere: ${cod}\nÎn WhatsApp: Setări → Dispozitive conectate → Conectează un dispozitiv → „Conectează cu număr de telefon".`);
        } catch (e) {
          console.log('Nu s-a putut cere codul de asociere:', e?.message ?? e);
        }
      }
    } else if (qr) {
      console.log('Scanează codul din WhatsApp → Setări → Dispozitive conectate → Conectează un dispozitiv:');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      console.log('Conectat.');
      if (mod === 'grupuri') {
        const grupuri = await sock.groupFetchAllParticipating();
        for (const g of Object.values(grupuri)) console.log(`${g.id}\t${g.subject}`);
        console.log('\nPentru o conversație directă (ex. dispecerul) folosești doar numărul cu prefix, fără +: DISPECER=40712345678.');
        process.exit(0);
      }
      console.log(DISPECER ? `Ascult doar chatul dispecerului${LISTA ? ' și lista zilnică' : ''}. Ctrl+C ca să oprești.` : 'Aștept istoricul ca să găsesc chatul dispecerului…');
      if (!serverPornit) {
        serverPornit = true;
        pornesteServer();
      }
    }
    if (connection === 'close') {
      const cod = lastDisconnect?.error?.output?.statusCode;
      if (cod === DisconnectReason.loggedOut) {
        console.log('Deconectat din WhatsApp. Șterge folderul „sesiune” și scanează din nou.');
        process.exit(1);
      }
      porneste(); // reconectare
    }
  });

  if (mod === 'asculta') {
    sock.ev.on('messages.upsert', ({ messages, type }) => messages.forEach((m) => prelucreaza(m, type)));
    // Mesaje editate: WhatsApp le trimite ca actualizare a mesajului original (același id), cu textul nou.
    sock.ev.on('messages.update', (actualizari) => {
      for (const { key, update } of actualizari) {
        const nou = update?.message?.editedMessage?.message;
        const t = nou?.conversation ?? nou?.extendedTextMessage?.text;
        if (t) prelucreaza({ key, message: nou, messageTimestamp: update.messageTimestamp }, 'editat', t);
      }
    });
    // Istoric: vine o singură dată, la prima conectare (după scanarea codului), dacă ISTORIC=1. Ia doar mesajele dispecerului.
    sock.ev.on('messaging-history.set', ({ messages, progress, isLatest }) => {
      console.log(`Istoric primit: ${messages.length} mesaje în total${progress != null ? `, progres ${progress}%` : ''}${isLatest ? ' (ultima parte)' : ''}.`);
      // Copie brută, doar local (mesaje/ e în .gitignore), ca să poată fi analizată fără o nouă conectare: node analiza.mjs
      appendFileSync(`${DIR_MESAJE}/istoric-brut.jsonl`, messages.map((m) => JSON.stringify({ key: m.key, t: m.messageTimestamp, nume: m.pushName, text: text(m), tipuri: Object.keys(m.message ?? {}), editat: Boolean(m.message?.editedMessage || m.message?.protocolMessage?.editedMessage) })).join('\n') + '\n');
      istoric.push(...messages);
      if (gasesteChaturi()) console.log('Am găsit chatul dispecerului și grupul cu lista zilnică, după conținut.');
      istoric.forEach((m) => prelucreaza(m, 'istoric'));
    });
  }
}

porneste();
BORDERIN_JS_SFARSIT
cat > zboruri.mjs <<'BORDERIN_ZB_SFARSIT'
// Urmărirea zborurilor de retur: întreabă un API doar când merită (după decolare) și ține cota lunară.
// Funcțiile de sus sunt pure (testate în zboruri.test.mjs); creazaUrmaritor le leagă de fișiere și de rețea.
import { readFileSync, writeFileSync } from 'node:fs';

export const MINUT = 60_000;
export const LIMITE = { aviationstack: 100 };
/** O cerere de tablă costă 2–4 unități; sub acest prag nu mai cerem (planul gratuit are 400 pe lună). */
export const UNITATI_MIN_AERODATABOX = 4;
const MAX_INCERCARI = 6;

/** Ora locală din textul AviationStack („2026-12-20T07:25:00+00:00” e de fapt ora locală a aeroportului). */
const localDin = (t) => (t ? String(t).slice(0, 16) : undefined);
const minuteDintre = (a, b) => Math.round((Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / MINUT);

/** Alege din răspunsul AviationStack zborul zilei cerute și îl aduce la forma folosită de aplicație. */
export function normalizeazaAviationstack(json, zbor, data) {
  const lista = json?.data ?? [];
  const f = lista.find((x) => x?.flight?.iata === zbor && x?.flight_date === data);
  if (!f) return undefined;
  const sosire = f.arrival ?? {};
  const programat = localDin(sosire.scheduled);
  const estimat = localDin(sosire.actual ?? sosire.estimated);
  const stare = { scheduled: 'programat', active: 'in-zbor', landed: 'aterizat', cancelled: 'anulat', incident: 'incident', diverted: 'deviat' }[f.flight_status] ?? 'necunoscut';
  return {
    status: stare,
    plecat: Boolean(f.departure?.actual) || stare === 'in-zbor' || stare === 'aterizat',
    programat,
    estimat,
    intarziere: programat && estimat ? minuteDintre(programat, estimat) : undefined,
    sursa: 'AviationStack',
  };
}

const STATUS_ADB = { Arrived: 'aterizat', Canceled: 'anulat', CanceledUncertain: 'anulat', Diverted: 'deviat', EnRoute: 'in-zbor', Departed: 'in-zbor', Approaching: 'in-zbor' };
const faraSpatii = (t) => String(t ?? '').replace(/\s+/g, '').toUpperCase();

/**
 * Alege din tabla de sosiri AeroDataBox zborul zilei cerute. Starea „Expected” rămâne și după decolare,
 * așa că „a plecat” = ora reală/estimată de plecare (UTC) a trecut deja.
 */
export function normalizeazaAerodatabox(json, zbor, data, acum) {
  const f = (json?.arrivals ?? []).find((x) => faraSpatii(x?.number) === zbor && (x?.arrival?.scheduledTime?.local ?? '').slice(0, 10) === data);
  if (!f) return undefined;
  const sosire = f.arrival ?? {};
  const programat = localDin(sosire.scheduledTime?.local);
  const estimat = localDin(sosire.revisedTime?.local);
  const stare = STATUS_ADB[f.status] ?? (f.status === 'Unknown' ? 'necunoscut' : 'programat');
  const plecareUtc = Date.parse(f.departure?.revisedTime?.utc ?? '');
  return {
    status: stare,
    plecat: stare === 'in-zbor' || stare === 'aterizat' || (Number.isFinite(plecareUtc) && plecareUtc <= acum),
    programat,
    estimat,
    intarziere: programat && estimat ? minuteDintre(programat, estimat) : undefined,
    plecareMs: Number.isFinite(plecareUtc) ? plecareUtc : undefined,
    sursa: 'AeroDataBox',
  };
}

/**
 * Dintr-o tablă de sosiri, zborurile care vin de la unul din aeroporturile cerute și aterizează (ora programată sau cea revizuită, la întârzieri) la cel mult `toleranta` minute (implicit 30) de ora cerută. Se completează doar dacă iese un singur zbor.
 * Întoarce numerele de zbor (fără spații), cel mai apropiat de oră primul.
 */
export function candidatiDinTabla(json, { aeroporturi, aterizareMs }, toleranta = TOLERANTA_CAUTARE_MIN) {
  const gasite = [];
  for (const f of json?.arrivals ?? []) {
    const plecare = f?.departure?.airport?.iata;
    const programata = Date.parse(f?.arrival?.scheduledTime?.utc ?? '');
    // Ora din rezervare poate fi cea programată sau, la un zbor întârziat, cea nouă: o potrivim cu amândouă.
    const revizuita = Date.parse(f?.arrival?.revisedTime?.utc ?? '');
    const diferente = [programata, revizuita].filter(Number.isFinite).map((o) => Math.abs(o - aterizareMs) / MINUT);
    if (!f?.number || !aeroporturi.includes(plecare) || !diferente.length) continue;
    const diferenta = Math.min(...diferente);
    if (diferenta <= toleranta) gasite.push({ zbor: faraSpatii(f.number), diferenta, de: plecare, programat: localDin(f.arrival.scheduledTime?.local) });
  }
  const unice = [...new Map(gasite.sort((a, b) => a.diferenta - b.diferenta).map((g) => [g.zbor, g])).values()];
  return unice;
}

/**
 * Zboruri care aterizează în jurul orei rezervării, de la ORICE aeroport (orașul din rezervare poate fi greșit), fără cele deja
 * luate de altă rezervare. Nu se completează nimic singur: aplicația le arată și alegi tu după ce afli de la pasager.
 */
export function sugestiiDinTabla(json, { aterizareMs, aeroporturi = [] }, excluse = new Set(), toleranta = TOLERANTA_CAUTARE_MIN, maxim = 10) {
  const dupaOra = [];
  const dinOras = [];
  for (const f of json?.arrivals ?? []) {
    const cod = f?.number ? faraSpatii(f.number) : '';
    const plecare = f?.departure?.airport?.iata;
    if (!cod || !/^[A-Z]{3}$/.test(plecare ?? '') || excluse.has(cod)) continue;
    const ore = [f?.arrival?.scheduledTime?.utc, f?.arrival?.revisedTime?.utc].map((x) => Date.parse(x ?? '')).filter(Number.isFinite);
    if (!ore.length) continue;
    const diferenta = Math.round(Math.min(...ore.map((o) => Math.abs(o - aterizareMs) / MINUT)));
    const z = { zbor: cod, de: plecare, programat: localDin(f.arrival.scheduledTime?.local), diferenta };
    // Ora din rezervare poate fi cea greșită: zborurile de la orașul din rezervare se arată și dacă diferă de oră (în ±6 ore).
    if (aeroporturi.includes(plecare) && diferenta <= SUGESTII_ORAS_MIN) dinOras.push({ ...z, oras: true });
    else if (diferenta <= toleranta) dupaOra.push(z);
  }
  const unice = (v) => [...new Map(v.sort((a, b) => a.diferenta - b.diferenta).map((g) => [g.zbor, g])).values()];
  return [...unice(dinOras).slice(0, 5), ...unice(dupaOra)].slice(0, maxim);
}

/** Cât de departe de ora rezervării căutăm zboruri de la orașul din rezervare, pentru lista de ales (minute). */
export const SUGESTII_ORAS_MIN = 360;

/** Cât poate diferi ora din rezervare de ora zborului: dispecerii o rotunjesc sau o iau dintr-o versiune mai veche a orarului. */
export const TOLERANTA_CAUTARE_MIN = 30;
/** Se schimbă când se schimbă regulile căutării: intrările făcute cu reguli vechi se caută din nou. */
const VERSIUNE_CAUTARE = 4;
const CAUTARE_INCEPE_ORE = 8; // nu căutăm cu o zi înainte, ci cu câteva ore înainte de aterizare
const CAUTARE_REINCERCARE_ORE = 2;
const CAUTARE_INCERCARI = 6;
const hhmm = (t) => (t ? String(t).slice(11, 16) : '?');

/** Explică, pentru jurnal, ce există în tablă în jurul orei și aeroporturilor cerute (doar coduri de zbor, aeroporturi și ore). */
export function descrieNepotrivire(json, { aeroporturi, aterizareMs }) {
  const sosiri = json?.arrivals ?? [];
  const dif = (f) => {
    const o = [f?.arrival?.scheduledTime?.utc, f?.arrival?.revisedTime?.utc].map((x) => Date.parse(x ?? '')).filter(Number.isFinite);
    return o.length ? Math.min(...o.map((x) => Math.abs(x - aterizareMs) / MINUT)) : Infinity;
  };
  const deLaCerute = sosiri.filter((f) => aeroporturi.includes(f?.departure?.airport?.iata)).map((f) => ({ f, d: dif(f) })).filter((x) => x.d <= 180).sort((a, b) => a.d - b.d).slice(0, 4);
  const altele = [...new Set(sosiri.filter((f) => !aeroporturi.includes(f?.departure?.airport?.iata) && dif(f) <= 15).map((f) => f?.departure?.airport?.iata ?? '?'))].slice(0, 8);
  const parti = [`tabla are ${sosiri.length} sosiri`];
  parti.push(
    deLaCerute.length
      ? `de la ${aeroporturi.join('/')} în jur de oră: ${deLaCerute.map(({ f, d }) => `${faraSpatii(f.number)} prog ${hhmm(f.arrival?.scheduledTime?.local)}${f.arrival?.revisedTime ? ` rev ${hhmm(f.arrival.revisedTime.local)}` : ''} (diferență ${Math.round(d)} min)`).join(', ')}`
      : `niciun zbor de la ${aeroporturi.join('/')} în ±3 ore`,
  );
  if (altele.length) parti.push(`la ora aceea (±15 min) sosesc și zboruri de la: ${altele.join(', ')}`);
  return parti.join('; ');
}

/** Dacă un singur zbor de la acele aeroporturi aterizează în ±3 ore, e probabil el (orarul a fost schimbat). Nu se completează „sigur”. */
export const TOLERANTA_PROBABIL_MIN = 90;

/**
 * Alege codul pentru o rezervare fără cod: sigur dacă un singur zbor e la cel mult 30 de minute (sau unul e la cel mult 10 minute
 * și următorul cu cel puțin 20 de minute mai departe); „probabil” dacă nu e nimic aproape, dar e un singur zbor în ±3 ore.
 * Întoarce { gasit, sigur } sau { motiv, tip: 'maiMulti' | 'niciunZbor' }.
 */
export function alegeCod(json, c) {
  const aproape = candidatiDinTabla(json, c);
  const lista = (v) => v.map((x) => `${x.zbor} (${Math.round(x.diferenta)} min)`).join(', ');
  if (aproape.length === 1) return { gasit: aproape[0], sigur: true };
  if (aproape.length > 1) {
    const [a, b] = aproape;
    if (a.diferenta <= 10 && b.diferenta - a.diferenta >= 20) return { gasit: a, sigur: true };
    return { tip: 'maiMulti', motiv: `mai mulți candidați: ${lista(aproape)}` };
  }
  const larg = candidatiDinTabla(json, c, TOLERANTA_PROBABIL_MIN);
  if (larg.length === 1) return { gasit: larg[0], sigur: false };
  if (larg.length > 1) return { tip: 'maiMulti', motiv: `mai mulți candidați în ±90 de minute: ${lista(larg)}` };
  return { tip: 'niciunZbor', motiv: `negăsit — ${descrieNepotrivire(json, c)}` };
}

/** Prima verificare: la jumătatea zborului, între 25 și 90 de minute înainte de aterizare. */
export function primaVerificare(aterizareMs, durataMin) {
  return aterizareMs - Math.min(90, Math.max(25, durataMin / 2)) * MINUT;
}

/**
 * După o verificare, când mai întrebăm (ms) sau null dacă am terminat.
 * - aterizat/anulat/deviat: gata.
 * - n-a plecat încă: la 15 minute după plecarea estimată (sau la 30 de minute, dacă nu o știm), cel mult până la o oră după aterizarea programată.
 * - a plecat și avem estimare: o ultimă verificare cu 20 de minute înainte de aterizare, dacă mai e timp.
 */
export function dupaVerificare(intrare, rezultat, acum) {
  const { aterizareMs } = intrare;
  const incercari = (intrare.incercari ?? 0) + 1;
  if (incercari >= MAX_INCERCARI) return null;
  if (!rezultat) return acum + 20 * MINUT;
  if (['aterizat', 'anulat', 'deviat', 'incident'].includes(rezultat.status)) return null;
  if (!rezultat.plecat) {
    if (acum > aterizareMs + 60 * MINUT) return null;
    // Dacă știm când e plecarea (estimată), reîncercăm la 15 minute după ea; altfel la 30 de minute.
    return rezultat.plecareMs ? Math.max(acum + 15 * MINUT, rezultat.plecareMs + 15 * MINUT) : acum + 30 * MINUT;
  }
  const ultima = aterizareMs - 20 * MINUT;
  if (!intrare.ultimaFacuta && ultima > acum + 5 * MINUT) return ultima;
  return null;
}

/**
 * Zborurile unei curse aterizează aproape unul de altul: le dăm aceeași primă verificare, ca un singur apel să le prindă pe toate.
 * Grupul = zboruri la cel mult 2 ore unul de altul, pe cel mult 3 ore în total. Ora comună = cea mai târzie dintre primele verificări
 * individuale (când au decolat toate), dar cu cel puțin 25 de minute înainte de ultima aterizare din grup.
 * Întoarce un Map id → moment, doar pentru intrările primite.
 */
export function primeVerificariGrupate(intrari) {
  const sortate = [...intrari].sort((a, b) => a.aterizareMs - b.aterizareMs);
  const grupuri = [];
  for (const z of sortate) {
    const g = grupuri.at(-1);
    if (g && z.aterizareMs - g.at(-1).aterizareMs <= 2 * 3600_000 && z.aterizareMs - g[0].aterizareMs <= 3 * 3600_000) g.push(z);
    else grupuri.push([z]);
  }
  const rezultat = new Map();
  for (const g of grupuri) {
    const ultima = g.at(-1).aterizareMs;
    const moment = Math.min(Math.max(...g.map((z) => primaVerificare(z.aterizareMs, z.durataMin))), ultima - 25 * MINUT);
    for (const z of g) rezultat.set(z.id, moment);
  }
  return rezultat;
}

export const lunaDin = (ms) => new Date(ms).toISOString().slice(0, 7);

/** Cota se resetează în luna următoare. Dacă un furnizor a refuzat deja, nu-l mai încercăm până la luna nouă. */
export function stareCota(cota, acum) {
  const luna = lunaDin(acum);
  return cota?.luna === luna ? cota : { luna };
}
export const poateFolosi = (cota, furnizor) => !cota[`${furnizor}_epuizat`] && (cota[furnizor] ?? 0) < (LIMITE[furnizor] ?? 0);
export const poateFolosiAerodatabox = (cota) => !cota.aerodatabox_epuizat && (cota.aerodatabox_ramase ?? Infinity) >= UNITATI_MIN_AERODATABOX;
export const dupaCerere = (cota, furnizor) => ({ ...cota, [furnizor]: (cota[furnizor] ?? 0) + 1 });
export const epuizat = (cota, furnizor) => ({ ...cota, [`${furnizor}_epuizat`]: true });

/** Răspunsul AviationStack care înseamnă „cota s-a terminat” (nu o eroare trecătoare). */
export const esteCotaDepasita = (status, json) => status === 429 || ['usage_limit_reached', 'rate_limit_reached'].includes(json?.error?.code);

/** Se anunță doar când estimarea s-a mutat cu cel puțin 10 minute față de ultima anunțată. */
export function mesajNotificare(zbor, rezultat, anuntat) {
  if (!rezultat?.estimat || rezultat.intarziere == null) return undefined;
  if (anuntat != null && Math.abs(rezultat.intarziere - anuntat) < 10) return undefined;
  if (anuntat == null && Math.abs(rezultat.intarziere) < 10) return undefined;
  const ora = rezultat.estimat.slice(11, 16);
  const semn = rezultat.intarziere > 0 ? `+${rezultat.intarziere}` : `${rezultat.intarziere}`;
  return { titlu: `Zbor ${zbor}`, text: `Aterizare estimată ${ora} (${semn} min)` };
}

async function cereAviationstack(z, cheie) {
  const baza = process.env.AVIATIONSTACK_URL ?? 'https://api.aviationstack.com/v1/flights';
  const url = `${baza}?access_key=${encodeURIComponent(cheie)}&flight_iata=${z.zbor}&arr_iata=${z.sosire}&limit=10`;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}

const localBudapesta = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest', dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms)).replace(' ', 'T');

/** Tabla de sosiri a aeroportului între două momente (cel mult 12 ore), cu plecarea fiecărui zbor. Trece prin RapidAPI. */
async function cereAerodatabox({ aeroport, deMs, panaMs }, cheie) {
  const baza = process.env.AERODATABOX_URL ?? 'https://aerodatabox.p.rapidapi.com';
  const url = `${baza}/flights/airports/iata/${aeroport}/${localBudapesta(deMs)}/${localBudapesta(panaMs)}?direction=Arrival&withCancelled=true&withCargo=false&withPrivate=false&withCodeshared=false&withLeg=true`;
  const r = await fetch(url, { headers: { 'x-rapidapi-key': cheie, 'x-rapidapi-host': 'aerodatabox.p.rapidapi.com' }, signal: AbortSignal.timeout(20000) });
  const json = await r.json().catch(() => ({}));
  const ramase = Number(r.headers.get('x-ratelimit-api-units-remaining'));
  return { status: r.status, json, ramase: Number.isFinite(ramase) ? ramase : undefined };
}

const citesteJson = (f, implicit) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return implicit;
  }
};

/**
 * Starea zborurilor trăiește în fișiere din `dir` (rămân doar local):
 *   zboruri.json (lista și rezultatele), cota-zboruri.json (cererile pe luna asta), chei-zboruri.json ({"aviationstack": "<cheia>"}).
 */
export function creazaUrmaritor({ dir, notifica = () => {}, cere = cereAviationstack, cereTabla = cereAerodatabox, acum = Date.now, log = console.log, pauzaMs = 1200, verbos = process.env.VERBOS !== '0' }) {
  const fZboruri = `${dir}/zboruri.json`;
  const fCota = `${dir}/cota-zboruri.json`;
  const fChei = `${dir}/chei-zboruri.json`;
  let zboruri = citesteJson(fZboruri, []);
  const salveaza = () => writeFileSync(fZboruri, JSON.stringify(zboruri));
  let pornit = false;

  /** Înlocuiește lista de urmărit: păstrează starea zborurilor care au rămas la aceeași oră, renunță la cele vechi. */
  function seteaza(lista) {
    const t = acum();
    const noi = [];
    for (const z of lista) {
      if (!/^[A-Z0-9]{2}\d{1,4}$/.test(z?.zbor ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(z?.data ?? '') || !Number.isFinite(z?.aterizareMs)) continue;
      if (z.aterizareMs < t - 6 * 3600_000) continue;
      const id = `${z.zbor}|${z.data}`;
      const vechi = zboruri.find((x) => x.id === id);
      const durataMin = Number.isFinite(z.durataMin) ? z.durataMin : 150;
      if (vechi && vechi.aterizareMs === z.aterizareMs) noi.push({ ...vechi, durataMin });
      else noi.push({ id, zbor: z.zbor, data: z.data, aterizareMs: z.aterizareMs, durataMin, sosire: /^[A-Z]{3}$/.test(z.sosire ?? '') ? z.sosire : 'BUD', urmator: primaVerificare(z.aterizareMs, durataMin), incercari: 0 });
    }
    // Zborurile încă neverificate ale aceleiași curse primesc aceeași oră de verificare.
    const neatinse = noi.filter((z) => !z.rezultat && !z.incercari);
    const comune = primeVerificariGrupate(neatinse);
    for (const z of neatinse) z.urmator = comune.get(z.id) ?? z.urmator;
    zboruri = noi.slice(0, 40);
    salveaza();
  }

  // Rezervările de retur fără cod de zbor: căutăm codul în tabla de sosiri, după aeroportul de plecare și ora aterizării.
  const fCautari = `${dir}/cautari-zboruri.json`;
  let cautari = citesteJson(fCautari, []);
  const salveazaCautari = () => writeFileSync(fCautari, JSON.stringify(cautari));

  function seteazaCautari(lista) {
    const t = acum();
    const noi = [];
    for (const c of lista) {
      const aeroporturi = (c?.aeroporturi ?? []).filter((a) => /^[A-Z]{3}$/.test(a)).slice(0, 8);
      if (typeof c?.rid !== 'string' || c.rid.length > 64 || !aeroporturi.length || !Number.isFinite(c?.aterizareMs)) continue;
      if (c.aterizareMs < t - 6 * 3600_000 || c.aterizareMs > t + 48 * 3600_000) continue;
      const vechi = cautari.find((x) => x.rid === c.rid && x.aterizareMs === c.aterizareMs);
      const repornit = () => ({ rid: c.rid, aterizareMs: c.aterizareMs, aeroporturi, urmator: c.aterizareMs - CAUTARE_INCEPE_ORE * 3600_000, incercari: 0, v: VERSIUNE_CAUTARE });
      // O căutare făcută cu alte aeroporturi sau cu reguli mai vechi nu mai spune nimic: se ia de la capăt, ca să apară rezultatul corect.
      const asemanatoare = vechi && vechi.v === VERSIUNE_CAUTARE && (vechi.aeroporturi ?? []).join() === aeroporturi.join();
      noi.push(asemanatoare ? { ...vechi, aeroporturi } : repornit());
    }
    cautari = noi.slice(0, 60);
    salveazaCautari();
  }

  /** Doar potrivirile fără dubii (un singur zbor) se întorc aplicației; la mai multe candidați nu completăm nimic. */
  const deduse = () => cautari.filter((c) => c.gasit).map((c) => ({ rid: c.rid, ...c.gasit }));
  /** Ce a făcut scriptul cu fiecare căutare: se arată în aplicație, ca să se vadă de ce o rezervare n-are (încă) cod. */
  const stari = () =>
    cautari.map((c) => ({
      rid: c.rid,
      text: c.gasit
        ? `găsit ${c.gasit.zbor}${c.gasit.probabil ? ' (probabil)' : ''}, programat ${hhmm(c.gasit.programat)}`
        : c.incercari
          ? `încercarea ${c.incercari}/${CAUTARE_INCERCARI}: ${c.motiv ?? 'negăsit'}`.slice(0, 300)
          : `prima căutare la ${hhmm(localBudapesta(c.urmator))} (ora Budapestei)`,
    }));
  const sugestii = () => cautari.filter((c) => (!c.gasit || c.gasit.probabil) && c.sugestii?.length).map((c) => ({ rid: c.rid, zboruri: c.sugestii }));

  /** Cheile vin de la aplicație (introduse în Setări). Se păstrează în chei-zboruri.json, doar pentru tine; cele goale nu schimbă nimic. */
  function seteazaChei(chei) {
    const actuale = citesteJson(fChei, {});
    let schimbat = false;
    for (const nume of ['aerodatabox', 'aviationstack']) {
      const v = chei?.[nume];
      if (typeof v === 'string' && /^[\x21-\x7e]{8,200}$/.test(v) && actuale[nume] !== v) {
        actuale[nume] = v;
        schimbat = true;
      }
    }
    if (schimbat) writeFileSync(fChei, JSON.stringify(actuale), { mode: 0o600 });
  }

  const rezultate = () => zboruri.filter((z) => z.rezultat).map((z) => ({ id: z.id, la: z.verificatLa, ...z.rezultat }));

  /** O cerere de tablă pe aeroport acoperă toate zborurile scadente de acolo (cel mult 12 ore). Întoarce rezultatele găsite, pe id. */
  async function dinTabla(scadente, chei, cota, t) {
    const gasite = new Map();
    const dupaAeroport = Map.groupBy ? Map.groupBy(scadente, (z) => z.sosire) : scadente.reduce((m, z) => m.set(z.sosire, [...(m.get(z.sosire) ?? []), z]), new Map());
    for (const [aeroport, zboruriAeroport] of dupaAeroport) {
      if (!poateFolosiAerodatabox(cota)) break;
      const deMs = Math.min(...zboruriAeroport.map((z) => z.aterizareMs)) - 60 * MINUT;
      const panaMs = Math.min(deMs + 12 * 60 * MINUT, Math.max(...zboruriAeroport.map((z) => z.aterizareMs)) + 60 * MINUT);
      try {
        const { status, json, ramase } = await cereTabla({ aeroport, deMs, panaMs }, chei.aerodatabox);
        if (ramase != null) cota = { ...cota, aerodatabox_ramase: ramase };
        if (status === 402 || status === 403) cota = epuizat(cota, 'aerodatabox'); // fără plan sau fără unități
        let gasit = 0;
        if (status === 200) {
          for (const z of zboruriAeroport) {
            const r = normalizeazaAerodatabox(json, z.zbor, z.data, t);
            if (r) (gasite.set(z.id, r), gasit++);
          }
        }
        log(`Tablă ${aeroport}: ${status === 200 ? `${gasit} din ${zboruriAeroport.length} zboruri găsite` : `răspuns ${status}`}${ramase != null ? ` (AeroDataBox: ${ramase} unități rămase)` : ''}.`);
      } catch (e) {
        log(`Tablă ${aeroport}: eroare de rețea (${e.name}).`);
      }
    }
    return { gasite, cota };
  }

  /** Caută codurile care lipsesc: o cerere de tablă pentru fiecare fereastră de 12 ore care acoperă rezervările în așteptare. */
  async function cautaCoduri(chei, cota, t) {
    const scadente = cautari.filter((c) => !c.gasit && c.urmator <= t && c.incercari < CAUTARE_INCERCARI && c.aterizareMs + 3 * 60 * MINUT > t).sort((a, b) => a.aterizareMs - b.aterizareMs);
    if (!scadente.length || !chei.aerodatabox) return cota;
    for (let i = 0; i < scadente.length && poateFolosiAerodatabox(cota); ) {
      const deMs = scadente[i].aterizareMs - 30 * MINUT;
      const panaMs = deMs + 12 * 60 * MINUT;
      const grup = scadente.slice(i).filter((c) => c.aterizareMs + 30 * MINUT <= panaMs);
      i += grup.length;
      try {
        const { status, json, ramase } = await cereTabla({ aeroport: 'BUD', deMs, panaMs }, chei.aerodatabox);
        if (ramase != null) cota = { ...cota, aerodatabox_ramase: ramase };
        if (status === 402 || status === 403) cota = epuizat(cota, 'aerodatabox');
        let gasite = 0;
        let probabile = 0;
        const motive = { maiMulti: 0, niciunZbor: 0 };
        for (const c of grup) {
          c.incercari++;
          c.urmator = t + CAUTARE_REINCERCARE_ORE * 3600_000;
          if (status !== 200) continue;
          const r = alegeCod(json, c);
          c.motiv = r.motiv;
          const luate = new Set([...zboruri.map((z) => z.zbor), ...cautari.filter((x) => x.gasit && x !== c).map((x) => x.gasit.zbor)]);
          c.sugestii = r.sigur ? undefined : sugestiiDinTabla(json, c, luate).map(({ zbor, de, programat, diferenta, oras }) => ({ zbor, de, programat, diferenta, ...(oras ? { oras: true } : {}) }));
          const eticheta = `  rezervarea ${c.rid.slice(0, 6)} (${c.aeroporturi.join('/')}, ${hhmm(localBudapesta(c.aterizareMs))}):`;
          if (r.gasit) {
            c.gasit = { zbor: r.gasit.zbor, de: r.gasit.de, programat: r.gasit.programat, probabil: !r.sigur || undefined };
            gasite++;
            if (!r.sigur) probabile++;
            if (verbos) log(`${eticheta} ${r.sigur ? 'găsit' : 'PROBABIL (singurul zbor din zonă, ora diferă mult; verifică)'} ${c.gasit.zbor} de la ${c.gasit.de}, programat ${hhmm(c.gasit.programat)} (diferență ${Math.round(r.gasit.diferenta)} min)`);
          } else {
            motive[r.tip]++;
            if (verbos) log(`${eticheta} ${r.motiv}`);
          }
        }
        const nepotrivite = grup.length - gasite;
        const detalii = (nepotrivite && status === 200 ? ` Restul: ${motive.maiMulti} cu mai mulți candidați, ${motive.niciunZbor} fără niciun zbor potrivit de la acel aeroport.` : '') + (probabile ? ` (${probabile} dintre cele găsite sunt doar probabile.)` : '');
        log(`Căutare coduri: ${status === 200 ? `${gasite} din ${grup.length} rezervări potrivite.${detalii}` : `răspuns ${status}`}${ramase != null ? ` (AeroDataBox: ${ramase} unități rămase)` : ''}`);
      } catch (e) {
        log(`Căutare coduri: eroare de rețea (${e.name}).`);
        break;
      }
    }
    salveazaCautari();
    return cota;
  }

  async function verifica() {
    const t0 = acum();
    if (cautari.some((c) => !c.gasit && c.urmator <= t0 && c.incercari < CAUTARE_INCERCARI && c.aterizareMs + 3 * 60 * MINUT > t0)) {
      const cota0 = await cautaCoduri(citesteJson(fChei, {}), stareCota(citesteJson(fCota, {}), t0), t0);
      writeFileSync(fCota, JSON.stringify(cota0));
      await new Promise((r) => setTimeout(r, pauzaMs)); // planul gratuit: 1 cerere pe secundă
    }
    const t = acum();
    const scadente = zboruri.filter((z) => z.urmator != null && z.urmator <= t);
    const chei = citesteJson(fChei, {});
    // Un zbor nou primește imediat o primă stare din tablă (estimarea de dinainte de decolare), ca chipul să nu rămână gri până la prima verificare.
    const initiale = zboruri.filter((z) => !z.rezultat && !z.initiala && !scadente.includes(z) && z.aterizareMs > t - 60 * MINUT && z.aterizareMs < t + 12 * 60 * MINUT);
    if (!scadente.length && !(initiale.length && chei.aerodatabox)) return;
    let cota = stareCota(citesteJson(fCota, {}), t);
    if (initiale.length && chei.aerodatabox) {
      const { gasite: g0, cota: c0 } = await dinTabla(initiale, chei, cota, t);
      cota = c0;
      for (const z of initiale) {
        z.initiala = true;
        const r = g0.get(z.id);
        if (r) (z.rezultat = r, z.verificatLa = t);
      }
      if (!scadente.length) {
        writeFileSync(fCota, JSON.stringify(cota));
        salveaza();
        return;
      }
    }
    let gasite = new Map();
    if (chei.aerodatabox) ({ gasite, cota } = await dinTabla(scadente, chei, cota, t));
    for (const z of scadente) {
      let rezultat = gasite.get(z.id);
      if (!rezultat) {
        // Rezerva: AviationStack, o cerere pe zbor.
        if (!chei.aviationstack || !poateFolosi(cota, 'aviationstack')) {
          log(`Zbor ${z.zbor}: nu pot verifica (${chei.aviationstack ? 'cota lunară e epuizată' : `lipsește cheia în ${fChei}`}).`);
          z.urmator = t + 60 * MINUT;
          continue;
        }
        try {
          const { status, json } = await cere(z, chei.aviationstack);
          cota = dupaCerere(cota, 'aviationstack');
          if (esteCotaDepasita(status, json)) cota = epuizat(cota, 'aviationstack');
          else rezultat = normalizeazaAviationstack(json, z.zbor, z.data);
          log(`Zbor ${z.zbor}: ${rezultat ? `${rezultat.status}${rezultat.intarziere != null ? `, întârziere ${rezultat.intarziere} min` : ''}` : status === 200 ? 'negăsit' : `răspuns ${status}`} (AviationStack: cerere ${cota.aviationstack}/${LIMITE.aviationstack} luna asta).`);
        } catch (e) {
          log(`Zbor ${z.zbor}: eroare de rețea (${e.name}).`);
        }
      }
      if (rezultat) {
        z.rezultat = rezultat;
        z.verificatLa = t;
        const mesaj = mesajNotificare(z.zbor, rezultat, z.anuntat);
        if (mesaj) {
          notifica(mesaj.titlu, mesaj.text);
          z.anuntat = rezultat.intarziere;
        }
      }
      if (z.urmator === z.aterizareMs - 20 * MINUT) z.ultimaFacuta = true;
      z.urmator = dupaVerificare(z, rezultat, t);
      z.incercari = (z.incercari ?? 0) + 1;
    }
    writeFileSync(fCota, JSON.stringify(cota));
    salveaza();
  }

  function porneste() {
    if (pornit) return;
    pornit = true;
    setInterval(() => verifica().catch((e) => log('Zboruri:', e.message)), MINUT);
  }

  let necautate = [];
  /** Rezervările de retur fără cod pe care aplicația n-a putut să le dea la căutare (fără oră, fără oraș sau oraș necunoscut). */
  function seteazaNecautate(lista) {
    necautate = (Array.isArray(lista) ? lista : []).slice(0, 40).map((x) => ({ motiv: String(x?.motiv ?? '').slice(0, 40), oras: x?.oras ? String(x.oras).slice(0, 40) : undefined }));
  }

  /** Detalii pentru jurnalul verbos: fiecare zbor și fiecare căutare, cu ora de la Budapesta și ce urmează. */
  function detalii() {
    const linii = [];
    for (const z of zboruri) {
      const r = z.rezultat;
      linii.push(`  zbor ${z.zbor} ${z.data}: aterizare programată ${hhmm(localBudapesta(z.aterizareMs))}, durată estimată ${z.durataMin} min, ${z.urmator != null ? `următoarea verificare ${hhmm(localBudapesta(z.urmator))}` : 'urmărire încheiată'}${r ? `; ultima stare: ${r.status}${r.estimat ? `, estimat ${hhmm(r.estimat)}` : ''}${r.intarziere != null ? ` (${r.intarziere > 0 ? '+' : ''}${r.intarziere} min)` : ''}, sursa ${r.sursa}` : '; încă nicio verificare'}`);
    }
    for (const c of cautari) {
      linii.push(`  rezervare ${c.rid.slice(0, 6)} fără cod: aeroporturi ${c.aeroporturi.join('/')}, aterizare ${hhmm(localBudapesta(c.aterizareMs))} (ora Budapestei), ${c.gasit ? `găsit ${c.gasit.zbor}` : c.incercari ? `încercarea ${c.incercari}/${CAUTARE_INCERCARI}: ${c.motiv ?? 'negăsit'}; următoarea căutare la ${hhmm(localBudapesta(c.urmator))} (ora Budapestei)` : `prima căutare la ${hhmm(localBudapesta(c.urmator))} (ora Budapestei)`}`);
    }
    const grupate = {};
    for (const n of necautate) {
      const cheie = n.motiv + (n.oras ? ` „${n.oras}"` : '');
      grupate[cheie] = (grupate[cheie] ?? 0) + 1;
    }
    for (const [cheie, n] of Object.entries(grupate)) linii.push(`  nu pot căuta codul (${cheie}): ${n} rezervări`);
    return linii;
  }

  /** Ce urmărim acum, pentru jurnal: câte zboruri, când e prima verificare, câte rezervări fără cod, ce chei avem. */
  function rezumat() {
    const chei = citesteJson(fChei, {});
    const urmatoare = zboruri.filter((z) => z.urmator != null).map((z) => z.urmator);
    return { zboruri: zboruri.length, prima: urmatoare.length ? Math.min(...urmatoare) : undefined, faraCod: cautari.filter((c) => !c.gasit).length, aerodatabox: Boolean(chei.aerodatabox), aviationstack: Boolean(chei.aviationstack) };
  }

  return { seteaza, seteazaCautari, seteazaNecautate, seteazaChei, rezumat, detalii, deduse, sugestii, stari, rezultate, verifica, porneste };
}
BORDERIN_ZB_SFARSIT

pas "3/5 Pachetele (poate dura câteva minute)"
npm install --no-audit --no-fund || npm install --no-audit --no-fund --legacy-peer-deps

pas "4/5 Token"
if [ -n "$BORDERIN_TOKEN" ]; then
  printf '%s\n' "$BORDERIN_TOKEN" > mesaje/token.txt
elif [ ! -s mesaje/token.txt ]; then
  printf 'Lipește tokenul generat în aplicație (Setări → Chei pentru servicii → WhatsApp): '
  read -r TOKEN </dev/tty
  [ -n "$TOKEN" ] || { echo "Token gol."; exit 1; }
  printf '%s\n' "$TOKEN" > mesaje/token.txt
fi

cat > porneste.sh <<'BORDERIN_START_SFARSIT'
#!/data/data/com.termux/files/usr/bin/bash
# Pornește citirea WhatsApp și o repornește dacă se oprește. Oprire: Ctrl+C.
cd "$(dirname "$0")"
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
while true; do
  node citeste.mjs asculta
  COD=$?
  [ "$COD" -eq 1 ] && break
  echo "Repornesc în 10 secunde…"; sleep 10
done
BORDERIN_START_SFARSIT
chmod +x porneste.sh

pas "5/5 Conectare la WhatsApp"
if [ -n "$FARA_CONECTARE" ]; then
  echo "Conectarea sărită (FARA_CONECTARE)."
elif [ ! -d sesiune ]; then
  printf 'Numărul tău de WhatsApp, cu prefix, fără + și fără spații (ex. 40712345678): '
  read -r NUMAR </dev/tty
  echo
  echo "Apare un cod de 8 caractere. În WhatsApp: Setări → Dispozitive conectate → Conectează un dispozitiv → «Conectează cu număr de telefon», apoi tastezi codul."
  echo "Ține telefonul deblocat câteva minute: primește istoricul și găsește singur chatul dispecerului și grupul cu lista. Apoi oprești cu Ctrl+C."
  echo "De acum înainte pornești cu:  $DIR/porneste.sh"
  NUMAR="$NUMAR" ISTORIC=1 node citeste.mjs asculta || true
else
  echo "Sesiunea există. Pornește cu:  $DIR/porneste.sh"
fi
