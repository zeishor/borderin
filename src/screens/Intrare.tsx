import { useState } from 'preact/hooks';
import { intraInCont, URL_SERVER_IMPLICIT } from '../sincron';
import { Field } from '../ui';

const K_FARA_CONT = 'borderin-fara-cont';
export const faraContAles = () => localStorage.getItem(K_FARA_CONT) === '1';

/** Formularul de intrare în cont: același în ecranul de pornire și în Automatizări. */
export function FormularIntrare() {
  const [adresa, setAdresa] = useState(URL_SERVER_IMPLICIT);
  const [utilizator, setUtilizator] = useState('');
  const [parola, setParola] = useState('');
  const [eroare, setEroare] = useState<string>();
  const [lucreaza, setLucreaza] = useState(false);
  const [nou, setNou] = useState(false);
  const [cod, setCod] = useState('');
  const [parola2, setParola2] = useState('');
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
        <input type="password" autocomplete={nou ? 'new-password' : 'current-password'} value={parola} onInput={(e) => setParola(e.currentTarget.value)} />
      </Field>
      {nou && (
        <>
          <Field label="Parola din nou">
            <input type="password" autocomplete="new-password" value={parola2} onInput={(e) => setParola2(e.currentTarget.value)} />
          </Field>
          <Field label="Cod de invitație">
            <input autocomplete="off" autocapitalize="none" value={cod} onInput={(e) => setCod(e.currentTarget.value)} />
          </Field>
        </>
      )}
      <button
        disabled={lucreaza || !utilizator.trim() || !parola || (nou && !cod.trim())}
        onClick={async () => {
          if (nou && parola !== parola2) return setEroare('Parolele nu sunt la fel.');
          setLucreaza(true);
          setEroare(await intraInCont(adresa, utilizator, parola, nou ? cod.trim() : undefined));
          setParola('');
          setParola2('');
          setLucreaza(false);
        }}
      >
        {lucreaza ? 'Un moment…' : nou ? 'Creează cont' : 'Intră în cont'}
      </button>{' '}
      <button onClick={() => (setNou(!nou), setEroare(undefined))}>{nou ? 'Am deja cont' : 'Cont nou'}</button>
      {eroare && <p class="eroare">{eroare}</p>}
      <p class="muted">
        Cont nou: ai nevoie de un cod de invitație de la administratorul serverului; parola o alegi tu (minim 8 caractere). Prima sincronizare trimite pe server tot ce ai pe acest dispozitiv și aduce ce există deja în cont. Înainte, e bine să faci un backup (Setări → Backup).
      </p>
    </>
  );
}

/** Ecranul de pornire când nu ești intrat într-un cont: intri sau continui fără cont (doar pe acest dispozitiv). */
export function IntrareScreen({ onFaraCont }: { onFaraCont: () => void }) {
  return (
    <div class="screen">
      <h1>Borderin</h1>
      <FormularIntrare />
      <p>
        <button
          onClick={() => {
            localStorage.setItem(K_FARA_CONT, '1');
            onFaraCont();
          }}
        >
          Continuă fără cont
        </button>
      </p>
      <p class="muted">Fără cont, datele rămân doar pe acest dispozitiv. Te poți conecta oricând din Setări → Automatizări.</p>
    </div>
  );
}
