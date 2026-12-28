import { Acordeon } from '../acordeon';
import { Fereastra } from '../fereastra';
import { saveSetari, useStore } from '../store';
import { Field } from '../ui';
import { iesiDinCont, sincron, useStareSincron } from '../sincron';
import { Administrare } from './Administrare';
import { FormularIntrare } from './Intrare';
import { WhatsappServer } from './WhatsappServer';

function Cont() {
  const { setari } = useStore();
  const stare = useStareSincron();

  if (setari.contNume) {
    return (
      <>
        <p>
          Ești intrat în contul <strong>{setari.contNume}</strong>. Cursele, rezervările, mașinile, deconturile și setările se păstrează pe server și apar la fel pe
          toate dispozitivele tale. Pozele (bilete, bonuri) se sincronizează și ele, dacă nu sunt prea mari (peste ~4 MB o poză rămâne doar pe dispozitiv, cu avertisment).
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
  return <FormularIntrare />;
}

/** Fereastra „Automatizări”: cum ajung rezervările și listele dispecerului singure în aplicație, pas cu pas. */
export function Automatizari({ onClose }: { onClose: () => void }) {
  const { setari } = useStore();

  return (
    <Fereastra titlu="Automatizări" onClose={onClose}>
      <p>
        <strong>Citire automată din WhatsApp.</strong> Serverul tău citește mesajele dispecerului și le dă aplicației: listele zilnice ajung singure în
        „Desemnări”, iar rezervările noi apar pe prima pagină, într-un banner, ca să le adaugi cu o atingere.
      </p>

      <Acordeon cheie="auto-cont" nivel={2} titlu="Cont Borderin (sincronizare între dispozitive)" deschisImplicit>
        <Cont />
      </Acordeon>

      {setari.contNume && <Administrare />}

      {setari.contNume && (
        <Acordeon cheie="auto-wa-server" nivel={2} titlu="WhatsApp pe server" deschisImplicit>
          <WhatsappServer />
        </Acordeon>
      )}

      <Acordeon cheie="auto-chei" nivel={2} titlu="Chei pentru zboruri" deschisImplicit={false}>
        <p class="muted">
          Pentru întârzierile de zbor, scriptul întreabă AeroDataBox (principal) și AviationStack (rezervă). Lipește aici cheile: aplicația le dă scriptului
          (pe serverul tău, dacă ești intrat în cont, altfel pe telefon) la fiecare sincronizare. Pe server rămân separat pentru fiecare cont, cu acces doar
          pentru serverul tău. Nu intră în backup.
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
          contul de pe aviationstack.com (100 de cereri pe lună). Dacă ștergi o cheie de aici, serverul o păstrează până o schimbi.
        </p>
      </Acordeon>

      <Acordeon cheie="auto-5" nivel={2} titlu="Ce trebuie să știi" deschisImplicit={false}>
        <ul class="pasi">
          <li>
            Citirea prin conectare ca „dispozitiv” nu e oficială și încalcă termenii WhatsApp. Serverul doar citește (nu trimite și nu marchează nimic ca citit), dar
            riscul ca numărul să fie restricționat nu e zero.
          </li>
          <li>
            Din chat ajung la aplicație doar rezervările (rânduri cu tab și dată) și listele zilnice (mai multe numere de mașină). Discuțiile tale cu dispecerul rămân
            pe telefon.
          </li>
          <li>Dacă dispecerul modifică un mesaj, scriptul îl actualizează. Lista de pe o zi se înlocuiește cu ultima versiune.</li>
        </ul>
      </Acordeon>
    </Fereastra>
  );
}
