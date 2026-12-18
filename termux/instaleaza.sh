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


function pornesteServer() {
  const srv = http.createServer((req, res) => {
    const origine = req.headers.origin;
    if (origine && ORIGINI.includes(origine)) {
      res.setHeader('Access-Control-Allow-Origin', origine);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return res.writeHead(401).end('token');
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
