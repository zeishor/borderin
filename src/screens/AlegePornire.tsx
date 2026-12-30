import { saveSetari, useStore } from '../store';
import { Field } from '../ui';

/** De unde pornește calculul: la tur (plan de preluare) poziția curentă sau adresa de acasă; la retur aeroportul, poziția curentă sau o adresă fixă. */
export function AlegePornire({ tip, dupa }: { tip: 'tur' | 'retur'; dupa?: () => void }) {
  const { setari } = useStore();
  if (tip === 'tur') {
    return (
      <Field label="Plan de preluare: pornești din">
        <select
          value={setari.pornireDinLocatie !== false ? 'locatie' : 'acasa'}
          onChange={async (e) => {
            await saveSetari({ ...setari, pornireDinLocatie: e.currentTarget.value === 'locatie' });
            dupa?.();
          }}
        >
          <option value="locatie">Poziția curentă</option>
          <option value="acasa">Adresa de acasă{setari.adresaPornire ? ` (${setari.adresaPornire})` : ' (din Setări)'}</option>
        </select>
      </Field>
    );
  }
  const mod = setari.pornireRetur ?? 'aeroport';
  return (
    <>
      <Field label="Ordinea de retur: pornești din">
        <select
          value={mod}
          onChange={async (e) => {
            await saveSetari({ ...setari, pornireRetur: e.currentTarget.value as 'aeroport' | 'locatie' | 'adresa' });
            dupa?.();
          }}
        >
          <option value="aeroport">Aeroportul din Budapesta</option>
          <option value="locatie">Poziția curentă</option>
          <option value="adresa">O adresă fixă</option>
        </select>
      </Field>
      {mod === 'adresa' && (
        <Field label="Adresa fixă de plecare la retur">
          <input
            value={setari.adresaPornireRetur ?? ''}
            placeholder="Budapest, Str. Exemplu 1"
            onChange={(e) => saveSetari({ ...setari, adresaPornireRetur: e.currentTarget.value.trim() })}
          />
        </Field>
      )}
    </>
  );
}
