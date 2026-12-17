import { useState } from 'preact/hooks';
import { Fereastra } from '../fereastra';
import { deblocheaza, ETICHETE, rezumat } from '../kvota';
import { saveSetari, useStore } from '../store';
import { sincronizeaza, type StareSincronizare } from '../whatsapp';
import { Field } from '../ui';

/** Fereastra „Chei pentru servicii de rute": cheile TomTom, Mapbox și openrouteservice și cât s-a folosit din fiecare. */
export function CheiServicii({ onClose }: { onClose: () => void }) {
  const { setari } = useStore();
  const [, reimprospateaza] = useState(0);
  const [wa, setWa] = useState<StareSincronizare>();
  return (
    <Fereastra titlu="Chei pentru servicii de rute" onClose={onClose}>
      <Field label="Cheia TomTom (gratuită, recomandată)">
        <input
          type="password"
          autocomplete="off"
          value={setari.tomtomCheie}
          onChange={(e) => saveSetari({ ...setari, tomtomCheie: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Cheia se ia de pe{' '}
        <a href="https://developer.tomtom.com/" target="_blank" rel="noopener">
          developer.tomtom.com
        </a>
        . Dă adrese mai exacte și durate cu trafic. Dacă o completezi, are prioritate față de openrouteservice. Rămâne pe telefon și
        nu intră în backup; la calcul se trimit doar adresele.
      </p>
      <Field label="Cheia Mapbox (gratuită, 100.000 pe lună)">
        <input
          type="password"
          autocomplete="off"
          value={setari.mapboxCheie ?? ''}
          onChange={(e) => saveSetari({ ...setari, mapboxCheie: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Cheia (token public) se ia de pe{' '}
        <a href="https://account.mapbox.com/" target="_blank" rel="noopener">
          account.mapbox.com
        </a>
        . Face duratele dintre puncte, cu cota cea mai mare; nu caută adrese. Rămâne pe telefon și nu intră în backup; se trimit doar coordonate.
      </p>
      <p class="muted">
        Serviciile lucrează împreună: TomTom caută adresele și dă traficul prezis pe porțiuni, Mapbox face duratele dintre puncte, iar când unul își
        epuizează cota sau dă eroare se trece la următorul.
      </p>
      {rezumat().map((x) => (
        <p class="muted" key={x.furnizor}>
          {ETICHETE[x.furnizor]}: {x.cota ? `${x.folosit.toLocaleString('ro-RO')} din ${x.cota.toLocaleString('ro-RO')} folosite luna aceasta (estimat de aplicație)` : 'fără contor lunar'}
          {x.blocatPana && (
            <>
              {' '}
              · oprit până la {new Date(x.blocatPana).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{' '}
              <button
                onClick={() => {
                  deblocheaza(x.furnizor);
                  reimprospateaza((n) => n + 1);
                }}
              >
                Reîncearcă
              </button>
            </>
          )}
        </p>
      ))}
      <Field label="Cheia openrouteservice (gratuită, alternativă)">
        <input
          type="password"
          autocomplete="off"
          value={setari.orsCheie}
          onChange={(e) => saveSetari({ ...setari, orsCheie: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Cheia se ia de pe{' '}
        <a href="https://account.heigit.org/" target="_blank" rel="noopener">
          account.heigit.org
        </a>
        . Rămâne pe telefon și nu intră în backup. Fără cheie, duratele sunt doar estimate. La calcularea rutei se trimit la
        openrouteservice numai adresele.
      </p>
      <Field label="WhatsApp: adresa scriptului">
        <input
          value={setari.waUrl ?? ''}
          placeholder="http://127.0.0.1:8787"
          onChange={(e) => saveSetari({ ...setari, waUrl: e.currentTarget.value.trim() })}
        />
      </Field>
      <Field label="WhatsApp: token">
        <input
          type="password"
          autocomplete="off"
          value={setari.waToken ?? ''}
          onChange={(e) => saveSetari({ ...setari, waToken: e.currentTarget.value.trim() })}
        />
      </Field>
      <p class="muted">
        Scriptul din tools/whatsapp-citire citește mesajele dispecerului și le dă aplicației doar când îi arăți tokenul lui (fișierul mesaje/token.txt). Listele
        zilnice ajung singure în „Desemnări”, iar rezervările apar într-un banner ca să le adaugi tu. Tokenul nu intră în backup.
      </p>
      <button
        onClick={async () => {
          setWa(await sincronizeaza());
        }}
      >
        Testează legătura
      </button>
      {wa && <p class="muted">{wa.ok ? `Merge: ${wa.mesaje} mesaje noi primite.` : wa.eroare}</p>}
    </Fereastra>
  );
}
