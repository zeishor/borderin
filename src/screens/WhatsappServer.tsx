import { useEffect, useState } from 'preact/hooks';
import { useStore } from '../store';
import { Field } from '../ui';

interface StareWa {
  stare: 'oprit' | 'conectare' | 'asteapta-cod' | 'conectat' | 'deconectat';
  cod?: string;
  codPanaLa?: number;
  dispecer?: boolean;
  lista?: boolean;
  eroare?: string;
}

const ETICHETA: Record<StareWa['stare'], string> = {
  oprit: 'Neasociat',
  conectare: 'Se conectează…',
  'asteapta-cod': 'Așteaptă codul în WhatsApp',
  conectat: 'Conectat',
  deconectat: 'Deconectat (reîncearcă singur)',
};

/** Asocierea numărului de WhatsApp cu serverul: ceri un cod, îl scrii în WhatsApp → Dispozitive conectate. */
export function WhatsappServer() {
  const { setari } = useStore();
  const baza = (setari.waUrl ?? '').replace(/\/$/, '');
  const antet = { Authorization: `Bearer ${setari.waToken}` };
  const [wa, setWa] = useState<StareWa>();
  const [numar, setNumar] = useState('');
  const [eroare, setEroare] = useState<string>();
  const [lucreaza, setLucreaza] = useState(false);

  async function reimprospateaza() {
    try {
      const r = await fetch(`${baza}/stare`, { headers: antet, signal: AbortSignal.timeout(8000) });
      if (r.ok) setWa(((await r.json()) as { sesiune: StareWa }).sesiune);
    } catch {
      /* se încearcă din nou la următoarea reîmprospătare */
    }
  }

  useEffect(() => {
    void reimprospateaza();
    const t = setInterval(reimprospateaza, 3000);
    return () => clearInterval(t);
  }, [baza, setari.waToken]);

  async function cereCod() {
    setLucreaza(true);
    setEroare(undefined);
    try {
      const r = await fetch(`${baza}/sesiune/cod`, {
        method: 'POST',
        headers: { ...antet, 'Content-Type': 'application/json' },
        body: JSON.stringify({ numar: numar.replace(/\D/g, '') }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!r.ok) setEroare(((await r.json().catch(() => ({}))) as { eroare?: string }).eroare ?? `Serverul a răspuns ${r.status}.`);
      await reimprospateaza();
    } catch {
      setEroare('Nu pot ajunge la server.');
    }
    setLucreaza(false);
  }

  async function deconecteaza() {
    if (!confirm('Scoți WhatsApp de pe server? Serverul nu va mai citi mesajele. Poți asocia din nou oricând.')) return;
    setLucreaza(true);
    try {
      await fetch(`${baza}/sesiune/iesire`, { method: 'POST', headers: antet, signal: AbortSignal.timeout(20_000) });
    } catch {
      setEroare('Nu pot ajunge la server.');
    }
    await reimprospateaza();
    setLucreaza(false);
  }

  const asociat = wa?.stare === 'conectat' || wa?.stare === 'deconectat';
  return (
    <>
      <p class="muted">
        Serverul citește mesajele dispecerului în locul telefonului tău (doar citește, nu trimite nimic). Asociezi numărul o singură dată, ca pe un
        dispozitiv conectat în WhatsApp.
      </p>
      <p>
        Stare: <strong>{wa ? ETICHETA[wa.stare] : '…'}</strong>
        {wa?.stare === 'conectat' && ` · chat dispecer: ${wa.dispecer ? 'găsit' : 'încă nu'} · listă zilnică: ${wa.lista ? 'găsită' : 'încă nu'}`}
      </p>
      {wa?.eroare && <p class="eroare">{wa.eroare}</p>}
      {wa?.stare === 'asteapta-cod' && wa.cod && (
        <>
          <p>
            Codul tău: <strong style="font-size:1.6em;letter-spacing:.15em">{wa.cod}</strong>
          </p>
          <p class="muted">
            În WhatsApp: Setări → Dispozitive conectate → Conectează un dispozitiv → „Conectează cu număr de telefon" și scrii codul. Lasă telefonul deblocat câteva
            minute: primește istoricul și serverul găsește singur chatul dispecerului și lista zilnică.
          </p>
        </>
      )}
      {!asociat && (
        <>
          <Field label="Numărul tău de WhatsApp (cu prefix, fără +)">
            <input inputMode="numeric" placeholder="40712345678" value={numar} onInput={(e) => setNumar(e.currentTarget.value)} />
          </Field>
          <button disabled={lucreaza || numar.replace(/\D/g, '').length < 8} onClick={cereCod}>
            {lucreaza ? 'Un moment…' : wa?.stare === 'asteapta-cod' ? 'Cere alt cod' : 'Cere codul de asociere'}
          </button>
        </>
      )}
      {(asociat || wa?.stare === 'asteapta-cod') && (
        <button disabled={lucreaza} onClick={deconecteaza}>
          Deconectează
        </button>
      )}
      {eroare && <p class="eroare">{eroare}</p>}
    </>
  );
}
