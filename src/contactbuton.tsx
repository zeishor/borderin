import { useState } from 'preact/hooks';
import { Fereastra } from './fereastra';
import { linkMesaj, textContact, umple } from './contact';
import { useBazaLocalitati } from './localitati';
import { waLink } from './phone';
import { saveRezervare, useStore } from './store';
import type { Contact as TipContact, Cursa, Rezervare } from './types';

/**
 * Starea contactării unui pasager și butoanele de contact. Apăsarea pe „Scrie", „Am ajuns" sau „Sună" marchează
 * singură pasagerul ca „contactat" (aplicația nu poate vedea ce trimiți în WhatsApp, deci marcarea înseamnă că ai deschis conversația).
 */
export function Contact({ r }: { r: Rezervare }) {
  const { curse } = useStore();
  const cursa = curse.find((c) => c.id === r.cursaId);
  const tel = r.telefoane.find((t) => t.numar.trim());
  const [alege, setAlege] = useState(false);
  const marcheaza = (canal: TipContact['canal']) => saveRezervare({ ...r, contactat: { la: Date.now(), canal } });

  return (
    <>
      <div class="actiuni">
        {r.contactat ? (
          <>
            <span class="ok">✓ Contactat {textContact(r.contactat)}</span>
            <button onClick={() => saveRezervare({ ...r, contactat: undefined })}>Anulează</button>
          </>
        ) : (
          <>
            <span class="pill necontactat">● Necontactat</span>
            <button onClick={() => marcheaza('manual')}>✓ Marchează contactat</button>
          </>
        )}
      </div>
      {tel && (
        <div class="actiuni">
          <button class="wa" onClick={() => setAlege(true)}>
            💬 Scrie
          </button>
          <a class="wa" href={`tel:${tel.numar.replace(/[^\d+]/g, '')}`} onClick={() => marcheaza('telefon')}>
            📞 Sună
          </a>
        </div>
      )}
      {alege && tel && (
        <AlegeMesaj r={r} cursa={cursa} numar={tel.numar} onClose={() => setAlege(false)} onTrimis={() => marcheaza('whatsapp')} />
      )}
    </>
  );
}

/** Fereastra cu mesajele din Setări, completate pentru pasager: alegi unul și se deschide WhatsApp cu el. */
export function AlegeMesaj(props: { r: Rezervare; cursa?: Cursa; numar: string; onClose: () => void; onTrimis: () => void }) {
  const { setari } = useStore();
  const baza = useBazaLocalitati();
  const trimis = () => {
    props.onTrimis();
    props.onClose();
  };
  return (
    <Fereastra titlu={`Scrie lui ${props.r.nume}`} onClose={props.onClose}>
      {setari.mesaje.length === 0 && <p class="muted">Nu ai mesaje. Adaugă-le în Setări → Mesaje către pasageri.</p>}
      <div class="mesaje-alege">
        {setari.mesaje.map((m) => (
          <a class="mesaj-optiune" key={m.id} href={linkMesaj(props.numar, umple(m.text, props.r, props.cursa, baza))} target="_blank" rel="noopener" onClick={trimis}>
            <strong>{m.titlu}</strong>
            <span class="muted">{umple(m.text, props.r, props.cursa, baza)}</span>
          </a>
        ))}
        <a class="mesaj-optiune" href={waLink(props.numar)} target="_blank" rel="noopener" onClick={trimis}>
          <strong>Doar deschide conversația</strong>
          <span class="muted">Fără text</span>
        </a>
      </div>
    </Fereastra>
  );
}
