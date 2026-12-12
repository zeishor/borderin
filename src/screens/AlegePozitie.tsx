import { useEffect, useState } from 'preact/hooks';
import { Fereastra } from '../fereastra';
import { incarcaLocalitati } from '../localitati';
import { candidatePozitie } from '../planifica';
import { centruLocalitate, coordonateDin, localitateDin } from '../ruta';
import { useStore } from '../store';
import type { Punct } from '../types';
import { Field } from '../ui';

const linkHarta = (p: Punct) => `https://www.google.com/maps?q=${p.lat},${p.lon}`;

/**
 * Alegi poziția corectă a unei adrese: dintre rezultatele găsite de TomTom (adrese și locuri, cu nume scris chiar greșit)
 * sau lipești coordonatele / linkul din Google Maps. Alegerea se ține minte pentru această adresă.
 */
export function AlegePozitie(props: { adresa: string; onAlege: (punct: Punct, eticheta?: string) => void; onClose: () => void }) {
  const { setari } = useStore();
  const [rezultate, setRezultate] = useState<{ lat: number; lon: number; eticheta: string }[] | undefined>();
  const [eroare, setEroare] = useState('');
  const [lipit, setLipit] = useState('');
  const [centru, setCentru] = useState<Punct | undefined>();
  const coordonate = coordonateDin(lipit, centru);

  useEffect(() => {
    let activ = true;
    incarcaLocalitati()
      .then((baza) => {
        const l = centruLocalitate(localitateDin(props.adresa, baza), baza);
        if (activ && l) setCentru({ lat: l.lat, lon: l.lon });
        return candidatePozitie(props.adresa, setari, baza);
      })
      .then((r) => activ && setRezultate(r))
      .catch((e) => activ && setEroare(e instanceof Error ? e.message : 'Nu am putut căuta.'));
    return () => {
      activ = false;
    };
  }, []);

  return (
    <Fereastra titlu="Alege poziția" onClose={props.onClose}>
      <p class="muted">{props.adresa}</p>
      {!rezultate && !eroare && <p class="muted">Caut…</p>}
      {eroare && <p class="aviz">{eroare}</p>}
      {rezultate && !rezultate.length && <p class="muted">Serviciul nu a găsit nimic. Lipește mai jos coordonatele sau linkul din Google Maps.</p>}
      <div class="mesaje-alege">
        {rezultate?.map((r) => (
          <div class="mesaj-optiune" key={`${r.lat}${r.lon}`}>
            <strong>{r.eticheta || `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}`}</strong>
            <div class="actiuni">
              <button class="incaseaza" onClick={() => props.onAlege({ lat: r.lat, lon: r.lon }, r.eticheta)}>
                Alege
              </button>
              <a class="wa" href={linkHarta(r)} target="_blank" rel="noopener">
                🗺 Vezi pe hartă
              </a>
            </div>
          </div>
        ))}
      </div>
      <Field label="Sau lipește coordonate, Plus Code sau link Google Maps">
        <input value={lipit} placeholder="45.7537, 21.2257  sau  9G8F+6X Localitate" onInput={(e) => setLipit(e.currentTarget.value)} />
      </Field>
      {lipit && !coordonate && <p class="muted">Nu recunosc coordonatele. Linkurile scurte (maps.app.goo.gl) nu se pot citi: deschide-le în Maps și copiază coordonatele sau linkul lung.</p>}
      {coordonate && (
        <div class="actiuni">
          <button class="incaseaza" onClick={() => props.onAlege(coordonate, 'Coordonate alese de tine')}>
            Folosește {coordonate.lat.toFixed(5)}, {coordonate.lon.toFixed(5)}
          </button>
          <a class="wa" href={linkHarta(coordonate)} target="_blank" rel="noopener">
            🗺 Vezi pe hartă
          </a>
        </div>
      )}
    </Fereastra>
  );
}
