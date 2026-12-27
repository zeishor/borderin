import { useState } from 'preact/hooks';
import { Acordeon } from '../acordeon';
import { Fereastra } from '../fereastra';
import { saveSetari, useStore } from '../store';
import { Field } from '../ui';
import { iesiDinCont, intraInCont, sincron, URL_SERVER_IMPLICIT, useStareSincron } from '../sincron';
import { sincronizeaza, type StareSincronizare } from '../whatsapp';

const URL_INSTALATOR = 'https://zeishor.github.io/borderin/termux/instaleaza.sh';
const COMANDA_TERMUX = `curl -fsSL ${URL_INSTALATOR} | bash`;

async function copiaza(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Rezervă pentru contexte în care API-ul clipboard e blocat: selectez un câmp ascuns și copiez.
    const camp = document.createElement('textarea');
    camp.value = text;
    camp.setAttribute('readonly', '');
    camp.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(camp);
    camp.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    camp.remove();
    return ok;
  }
}

/** Text de copiat în altă aplicație (Termux, WhatsApp…): bloc cu buton „Copiază” și confirmare pe loc. */
function CodCopiabil({ text, multiline = false }: { text: string; multiline?: boolean }) {
  const [stare, setStare] = useState<'copiat' | 'esec'>();
  async function apasa() {
    setStare((await copiaza(text)) ? 'copiat' : 'esec');
    setTimeout(() => setStare(undefined), 2000);
  }
  return (
    <div class="cod-copiabil">
      <code class={multiline ? 'multiline' : undefined}>{text}</code>
      <button class="copiaza" onClick={apasa} aria-label="Copiază în clipboard">
        {stare === 'copiat' ? '✓ Copiat' : stare === 'esec' ? 'Nu am putut' : '📋 Copiază'}
      </button>
    </div>
  );
}

function tokenNou(): string {
  const octeti = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...octeti)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function Cont() {
  const { setari } = useStore();
  const stare = useStareSincron();
  const [adresa, setAdresa] = useState(URL_SERVER_IMPLICIT);
  const [utilizator, setUtilizator] = useState('');
  const [parola, setParola] = useState('');
  const [eroare, setEroare] = useState<string>();
  const [lucreaza, setLucreaza] = useState(false);

  if (setari.contNume) {
    return (
      <>
        <p>
          Ești intrat în contul <strong>{setari.contNume}</strong>. Cursele, rezervările, mașinile, deconturile și setările se păstrează pe server și apar la fel pe
          toate dispozitivele tale. Pozele (bilete, bonuri) rămân pe dispozitivul pe care au fost făcute.
        </p>
        <p class="muted">
          {stare.activ ? 'Se sincronizează…' : stare.ultima ? `Ultima sincronizare: ${new Date(stare.ultima).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}.` : 'Încă nesincronizat.'}
          {stare.asteptare > 0 && ` ${stare.asteptare} modificări așteaptă să plece.`}
        </p>
        {stare.eroare && <p class="eroare">{stare.eroare}</p>}
        {stare.avertisment && <p class="muted">{stare.avertisment}</p>}
        <button disabled={stare.activ} onClick={() => void sincron.sincronizeaza()}>
          Sincronizează acum
        </button>{' '}
        <button
          onClick={async () => {
            if (confirm('Ieși din cont pe acest dispozitiv? Datele rămân aici, dar nu se mai sincronizează.')) await iesiDinCont();
          }}
        >
          Ieși din cont
        </button>
      </>
    );
  }
  return (
    <>
      <p class="muted">
        Cu un cont, datele tale sunt păstrate pe server și le vezi la fel pe telefon și pe calculator, cu copie de siguranță automată. Contul îl creează
        administratorul serverului; îți dă numele de intrare și o parolă.
      </p>
      <Field label="Adresa serverului">
        <input value={adresa} onChange={(e) => setAdresa(e.currentTarget.value)} />
      </Field>
      <Field label="Nume de intrare">
        <input autocomplete="username" autocapitalize="none" value={utilizator} onInput={(e) => setUtilizator(e.currentTarget.value)} />
      </Field>
      <Field label="Parola">
        <input type="password" autocomplete="current-password" value={parola} onInput={(e) => setParola(e.currentTarget.value)} />
      </Field>
      <button
        disabled={lucreaza || !utilizator.trim() || !parola}
        onClick={async () => {
          setLucreaza(true);
          setEroare(await intraInCont(adresa, utilizator, parola));
          setParola('');
          setLucreaza(false);
        }}
      >
        {lucreaza ? 'Intru…' : 'Intră în cont'}
      </button>
      {eroare && <p class="eroare">{eroare}</p>}
      <p class="muted">
        Prima sincronizare trimite pe server tot ce ai pe acest dispozitiv și aduce ce există deja în cont. Înainte, e bine să faci un backup (Setări → Backup).
      </p>
    </>
  );
}

/** Fereastra „Automatizări”: cum ajung rezervările și listele dispecerului singure în aplicație, pas cu pas. */
export function Automatizari({ onClose }: { onClose: () => void }) {
  const { setari } = useStore();
  const [stare, setStare] = useState<StareSincronizare>();
  const [lucreaza, setLucreaza] = useState(false);
  const [mesajToken, setMesajToken] = useState<string>();
  const token = setari.waToken ?? '';

  async function testeaza() {
    setLucreaza(true);
    setStare(await sincronizeaza());
    setLucreaza(false);
  }

  return (
    <Fereastra titlu="Automatizări" onClose={onClose}>
      <p>
        <strong>Citire automată din WhatsApp.</strong> Un mic script citește mesajele dispecerului și le dă aplicației: listele zilnice ajung singure în
        „Desemnări”, iar rezervările noi apar pe prima pagină, într-un banner, ca să le adaugi cu o atingere.
      </p>

      <Acordeon cheie="auto-cont" nivel={2} titlu="Cont Borderin (sincronizare între dispozitive)" deschisImplicit>
        <Cont />
      </Acordeon>

      <Acordeon cheie="auto-1" nivel={2} titlu="Varianta cu Termux · Pasul 1 · Token" deschisImplicit={false}>
        <p class="muted">Tokenul e parola dintre aplicație și script: fără el, scriptul nu dă nimic nimănui.</p>
        <Field label="Token">
          <input
            type="password"
            autocomplete="off"
            value={token}
            onChange={(e) => saveSetari({ ...setari, waToken: e.currentTarget.value.trim() })}
          />
        </Field>
        <button
          onClick={async () => {
            const t = tokenNou();
            await saveSetari({ ...setari, waToken: t });
            setMesajToken((await copiaza(t)) ? 'Token generat și copiat. Îl lipești la pasul 2, când îl cere scriptul.' : 'Token generat. Copiază-l cu butonul de mai jos.');
          }}
        >
          {token ? 'Generează unul nou' : 'Generează tokenul'}
        </button>
        {mesajToken && <p class="muted">{mesajToken}</p>}
        {token && <CodCopiabil text={token} />}
        <p class="muted">Dacă generezi unul nou, trebuie pus din nou și în script. Nu intră în backup.</p>
      </Acordeon>

      <Acordeon cheie="auto-2" nivel={2} titlu="Pasul 2 · Telefon (Termux)" deschisImplicit={false}>
        <ol class="pasi">
          <li>
            Instalează <strong>Termux</strong> de pe{' '}
            <a href="https://f-droid.org/packages/com.termux/" target="_blank" rel="noopener">
              F-Droid
            </a>
            , nu din Google Play (versiunea de acolo nu mai e întreținută).
          </li>
          <li>
            Deschide Termux și rulează comanda de mai jos. Instalează tot ce trebuie (Node.js, scriptul, pachetele).
            <CodCopiabil text={COMANDA_TERMUX} />
          </li>
          <li>
            Când îți cere <strong>tokenul</strong>, lipește-l pe cel de la pasul 1. Apoi îți cere <strong>numărul tău de WhatsApp</strong> (cu prefix, fără +, de exemplu
            40712345678).
          </li>
          <li>
            Apare un <strong>cod de 8 caractere</strong>. În WhatsApp: Setări → Dispozitive conectate → Conectează un dispozitiv → „Conectează cu număr de
            telefon” și tastezi codul.
          </li>
          <li>
            Lasă telefonul deblocat câteva minute: primește istoricul și găsește singur chatul dispecerului și grupul cu lista zilnică. După ce nu mai apar
            rânduri noi, oprește cu <code>Ctrl+C</code> (în Termux, tasta Ctrl din bara de jos, apoi C).
          </li>
          <li>
            De acum înainte pornești cu comanda de mai jos. Scriptul se repornește singur dacă se oprește.
            <CodCopiabil text="~/borderin-wa/porneste.sh" />
          </li>
          <li>
            Scoate Termux de sub restricțiile de baterie: Setări Android → Aplicații → Termux → Baterie → „Fără restricții”. Altfel Android îl poate opri în
            fundal.
          </li>
        </ol>
      </Acordeon>

      <Acordeon cheie="auto-3" nivel={2} titlu="Pasul 3 · Legătura cu aplicația" deschisImplicit={false}>
        <Field label="Adresa scriptului">
          <input
            value={setari.waUrl ?? ''}
            placeholder="http://127.0.0.1:8787"
            onChange={(e) => saveSetari({ ...setari, waUrl: e.currentTarget.value.trim() })}
          />
        </Field>
        <p class="muted">Lasă gol dacă scriptul rulează pe același telefon (adresa implicită e cea de mai jos). Scriptul răspunde doar pe acest dispozitiv.</p>
        <CodCopiabil text="http://127.0.0.1:8787" />
        <button disabled={!token || lucreaza} onClick={testeaza}>
          {lucreaza ? 'Verific…' : 'Testează legătura'}
        </button>
        {!token && <p class="muted">Generează întâi tokenul, la pasul 1.</p>}
        {stare && (
          <p class={stare.ok ? 'muted' : 'eroare'}>
            {stare.ok ? `Merge. Am primit ${stare.mesaje} mesaje noi (liste și rezervări).` : stare.eroare}
          </p>
        )}
        <p class="muted">
          Aplicația ia mesajele noi când o deschizi și din minut în minut cât e deschisă. Listele se salvează pe ziua următoare, iar rezervările rămân în banner
          până le adaugi sau le ignori.
        </p>
      </Acordeon>

      <Acordeon cheie="auto-chei" nivel={2} titlu="Pasul 4 · Chei pentru zboruri" deschisImplicit={false}>
        <p class="muted">
          Pentru întârzierile de zbor, scriptul de pe telefon întreabă AeroDataBox (principal) și AviationStack (rezervă). Lipește aici cheile: aplicația le dă
          scriptului de pe acest telefon, la fiecare sincronizare. Nu intră în backup și nu pleacă nicăieri altundeva.
        </p>
        <Field label="Cheia AeroDataBox (RapidAPI)">
          <input
            type="password"
            autocomplete="off"
            value={setari.aerodataboxCheie ?? ''}
            onChange={(e) => saveSetari({ ...setari, aerodataboxCheie: e.currentTarget.value.trim() })}
          />
        </Field>
        <Field label="Cheia AviationStack (rezervă)">
          <input
            type="password"
            autocomplete="off"
            value={setari.aviationstackCheie ?? ''}
            onChange={(e) => saveSetari({ ...setari, aviationstackCheie: e.currentTarget.value.trim() })}
          />
        </Field>
        <p class="muted">
          AeroDataBox: pe rapidapi.com, abonează-te la planul gratuit (Basic, 400 de unități pe lună), apoi copiezi „X-RapidAPI-Key". AviationStack: cheia din
          contul de pe aviationstack.com (100 de cereri pe lună). Dacă ștergi o cheie de aici, scriptul o păstrează până o schimbi în{' '}
          <code>~/borderin-wa/mesaje/chei-zboruri.json</code>.
        </p>
      </Acordeon>

      <Acordeon cheie="auto-4" nivel={2} titlu="Varianta pe laptop" deschisImplicit={false}>
        <p class="muted">
          Pentru încercări. În folderul proiectului, în <code>tools/whatsapp-citire</code>:
        </p>
        <CodCopiabil text="cd tools/whatsapp-citire" />
        <CodCopiabil text="npm install" />
        <CodCopiabil text="ISTORIC=1 npm run asculta" />
        <p class="muted">Scanezi codul QR din terminal. Tokenul îl pui în fișierul de mai jos (același ca în aplicație).</p>
        <CodCopiabil text="mesaje/token.txt" />
        <p class="muted">Apoi pornești, de fiecare dată, cu comanda de mai jos. Laptopul trebuie să rămână pornit. Adresa scriptului rămâne cea implicită.</p>
        <CodCopiabil text="npm run asculta" />
      </Acordeon>

      <Acordeon cheie="auto-5" nivel={2} titlu="Ce trebuie să știi" deschisImplicit={false}>
        <ul class="pasi">
          <li>
            Citirea prin conectare ca „dispozitiv” nu e oficială și încalcă termenii WhatsApp. Scriptul doar citește (nu trimite și nu marchează nimic ca citit), dar
            riscul ca numărul să fie restricționat nu e zero.
          </li>
          <li>
            Din chat ajung la aplicație doar rezervările (rânduri cu tab și dată) și listele zilnice (mai multe numere de mașină). Discuțiile tale cu dispecerul rămân
            pe telefon.
          </li>
          <li>Cine are tokenul și adresa poate citi acele mesaje de pe același dispozitiv; de aceea tokenul nu intră în backup.</li>
          <li>Dacă dispecerul modifică un mesaj, scriptul îl actualizează. Lista de pe o zi se înlocuiește cu ultima versiune.</li>
          <li>Pe telefon, nu am putut verifica dacă browserul îți permite aplicației să citească adresa locală; dacă testul eșuează, spune-mi mesajul.</li>
        </ul>
      </Acordeon>
    </Fereastra>
  );
}
