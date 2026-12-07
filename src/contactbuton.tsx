import { linkMesaj, textContact, umple } from './contact';
import { saveRezervare, useStore } from './store';
import type { Contact as TipContact, Rezervare } from './types';

/**
 * Starea contactării unui pasager și butoanele de contact. Apăsarea pe „Scrie", „Am ajuns" sau „Sună" marchează
 * singură pasagerul ca „contactat" (aplicația nu poate vedea ce trimiți în WhatsApp, deci marcarea înseamnă că ai deschis conversația).
 */
export function Contact({ r }: { r: Rezervare }) {
  const { setari, curse } = useStore();
  const cursa = curse.find((c) => c.id === r.cursaId);
  const tel = r.telefoane.find((t) => t.numar.trim());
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
          <a class="wa" href={linkMesaj(tel.numar, umple(setari.mesajSalut, r, cursa))} target="_blank" rel="noopener" onClick={() => marcheaza('whatsapp')}>
            💬 Scrie
          </a>
          <a class="wa" href={linkMesaj(tel.numar, umple(setari.mesajAjuns, r, cursa))} target="_blank" rel="noopener" onClick={() => marcheaza('whatsapp')}>
            📍 Am ajuns
          </a>
          <a class="wa" href={`tel:${tel.numar.replace(/[^\d+]/g, '')}`} onClick={() => marcheaza('telefon')}>
            📞 Sună
          </a>
        </div>
      )}
    </>
  );
}
