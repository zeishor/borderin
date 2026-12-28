import { back } from '../router';
import { deleteRezervare, saveRezervare, useStore } from '../store';
import { waLink } from '../phone';
import { Contact } from '../contactbuton';
import { Incasare } from '../incasare';
import { Field, Screen } from '../ui';
import { linkZbor } from '../zbor';
import { esteZbor } from '../ore';
import { adreseDinText, textDinAdrese } from '../adrese';
import { NavButoane } from '../navbuton';
import type { Directie, Moneda, Plata, Rezervare, StarePlata, Telefon } from '../types';

export function RezervareScreen({ id }: { id: string }) {
  const { rezervari } = useStore();
  const r = rezervari.find((x) => x.id === id);
  if (!r) return <Screen title="Rezervare" backTo="/"><p class="empty">Rezervarea nu există.</p></Screen>;

  const set = (patch: Partial<Rezervare>) => saveRezervare({ ...r, ...patch });
  const setPlata = (patch: Partial<Plata>) => set({ plata: { ...r.plata, ...patch } });
  const setTel = (i: number, patch: Partial<Telefon>) =>
    set({ telefoane: r.telefoane.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const text = (k: 'zbor' | 'orasZbor' | 'preluare' | 'lasare' | 'observatii' | 'eticheta') => ({
    value: r[k] ?? '',
    onInput: (e: Event) => set({ [k]: (e.currentTarget as HTMLInputElement).value || undefined, ...(k === 'preluare' || k === 'lasare' ? { adresePasageri: undefined } : {}), ...(k === 'zbor' ? { zborDedus: undefined, zborIncert: undefined, zborSugestii: undefined, zborCautare: undefined, zborInfo: undefined, zborOraProgramata: undefined } : {}) }),
  });

  async function sterge() {
    if (confirm('Ștergi rezervarea?')) {
      await deleteRezervare(id);
      back(`/cursa/${r!.cursaId}`);
    }
  }

  return (
    <Screen title={r.nume || 'Rezervare'} backTo={`/cursa/${r.cursaId}`}>
      <Field label="Nume">
        <input value={r.nume} onInput={(e) => set({ nume: e.currentTarget.value })} />
      </Field>

      <div class="grid">
        <Field label="Direcție">
          <select value={r.directie} onChange={(e) => set({ directie: e.currentTarget.value as Directie })}>
            <option value="dus">Dus</option>
            <option value="retur">Retur</option>
          </select>
        </Field>
        <Field label="Pasageri">
          <input type="number" min={1} value={r.pasageri} onInput={(e) => set({ pasageri: Number(e.currentTarget.value) || 1 })} />
        </Field>
        <Field label={r.directie === 'dus' && !esteZbor(r) ? 'Ora (sosire la adresă, nu zbor)' : 'Ora'}>
          <input type="time" value={r.ora ?? ''} onInput={(e) => set({ ora: e.currentTarget.value || undefined })} />
        </Field>
        <Field label={r.zborIncert ? 'Cod zbor (PROBABIL, găsit automat: verifică-l)' : r.zborDedus ? 'Cod zbor (găsit automat după oraș și oră)' : 'Cod zbor'}>
          <input {...text('zbor')} />
        </Field>
        <Field label={r.directie === 'dus' ? 'Zbor spre' : 'Zbor de la / către'}>
          <input {...text('orasZbor')} />
        </Field>
      </div>

      {r.zborCautare && !r.zbor && <p class="muted">Căutare automată a codului: {r.zborCautare}</p>}

      {r.zborSugestii && r.zborSugestii.length > 0 && (!r.zbor || r.zborIncert) && (() => {
        const libere = r.zborSugestii.filter((z) => !rezervari.some((x) => x.id !== r.id && x.cursaId === r.cursaId && x.zbor === z.zbor));
        const buton = (z: NonNullable<Rezervare['zborSugestii']>[number]) => {
          const ora = z.programat?.slice(11, 16);
          return (
            <button
              type="button"
              class="chip zbor zbor-gri"
              onClick={() => set({ zbor: z.zbor, zborDedus: undefined, zborIncert: undefined, zborSugestii: undefined, zborCautare: undefined, zborInfo: undefined, zborOraProgramata: ora && ora !== r.ora ? ora : undefined })}
            >
              ✈ {z.zbor} · {z.de}
              {ora ? ` · ${ora}` : ''}
            </button>
          );
        };
        const dinOras = libere.filter((z) => z.oras);
        const dupaOra = libere.filter((z) => !z.oras);
        return (
          <div class="sugestii-zbor">
            {dinOras.length > 0 && (
              <>
                <p class="muted">Zboruri de la orașul din rezervare (ora Budapestei). Alege-l pe cel corect după ce afli de la pasager:</p>
                <div class="chips">{dinOras.map(buton)}</div>
              </>
            )}
            {dupaOra.length > 0 && (
              <>
                <p class="muted">Zboruri care aterizează în jurul orei {r.ora ?? ''}, de la alte aeroporturi:</p>
                <div class="chips">{dupaOra.map(buton)}</div>
              </>
            )}
          </div>
        );
      })()}

      {r.zbor && linkZbor(r.zbor) && (
        <p>
          <a class="wa" href={linkZbor(r.zbor)} target="_blank" rel="noopener">
            ✈ Urmărește zborul {r.zbor}
          </a>
        </p>
      )}

      <h2 class="day">Telefoane</h2>
      {r.telefoane.map((t, i) => (
        <div class="row phone" key={i}>
          <input placeholder="Număr" value={t.numar} onInput={(e) => setTel(i, { numar: e.currentTarget.value })} />
          <input placeholder="Etichetă" value={t.eticheta ?? ''} onInput={(e) => setTel(i, { eticheta: e.currentTarget.value || undefined })} />
          {t.numar.trim() && (
            <a class="wa" href={waLink(t.numar)} target="_blank" rel="noopener" onClick={() => set({ contactat: { la: Date.now(), canal: 'whatsapp' } })}>
              WhatsApp
            </a>
          )}
          <button class="icon" aria-label="Șterge numărul" onClick={() => set({ telefoane: r.telefoane.filter((_, j) => j !== i) })}>
            ✕
          </button>
        </div>
      ))}
      <button onClick={() => set({ telefoane: [...r.telefoane, { numar: '' }] })}>+ Număr</button>

      <Field label="Preluare">
        <input {...text('preluare')} />
      </Field>
      <Field label="Lăsare">
        <input {...text('lasare')} />
      </Field>
      {r.pasageri > 1 && (() => {
        // La grup, fiecare pasager poate fi preluat/lăsat la altă adresă. Planul de rută folosește câmpul de mai sus, pe care îl construim din ele.
        const camp = r.directie === 'dus' ? 'preluare' : 'lasare';
        const adrese = (r.adresePasageri ?? adreseDinText(r[camp], r.pasageri)).slice();
        while (adrese.length < r.pasageri) adrese.push('');
        const completate = adrese.filter((a) => a.trim()).length;
        const schimba = (i: number, v: string) => {
          const noi = adrese.map((a, j) => (j === i ? v : a));
          set({ adresePasageri: noi, [camp]: textDinAdrese(noi) });
        };
        return (
          <details class="adrese-pasageri" open={completate > 1}>
            <summary>{r.directie === 'dus' ? 'Preluare' : 'Lăsare'} pe pasager ({r.pasageri})</summary>
            <p class="muted">Dacă pasagerii sunt {r.directie === 'dus' ? 'preluați' : 'lăsați'} la adrese diferite, scrie-le aici. Locurile goale merg la prima adresă completată, iar planul de rută ia în calcul fiecare adresă.</p>
            {adrese.map((a, i) => (
              <Field label={`Pasager ${i + 1}`} key={i}>
                <input value={a} placeholder={i === 0 ? '' : 'ca prima adresă'} onInput={(e) => schimba(i, e.currentTarget.value)} />
              </Field>
            ))}
          </details>
        );
      })()}
      <NavButoane preluare={r.preluare} lasare={r.lasare} />
      <h2 class="day">Contact</h2>
      <Contact r={r} />
      <Field label="Observații">
        <textarea rows={3} {...text('observatii')} />
      </Field>
      <Field label="Etichetă din mesaj">
        <input {...text('eticheta')} />
      </Field>

      <h2 class="day">Plată</h2>
      <div class="grid">
        <Field label="Stare">
          <select value={r.plata.stare} onChange={(e) => setPlata({ stare: e.currentTarget.value as StarePlata })}>
            <option value="de_incasat">De încasat</option>
            <option value="achitat">Achitat</option>
          </select>
        </Field>
        <Field label="Metodă (cash, OP…)">
          <input value={r.plata.metoda ?? ''} onInput={(e) => setPlata({ metoda: e.currentTarget.value || undefined })} />
        </Field>
        <Field label="Sumă">
          <input
            type="number"
            min={0}
            value={r.plata.suma ?? ''}
            onInput={(e) => setPlata({ suma: e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value) })}
          />
        </Field>
        <Field label="Monedă">
          <select value={r.plata.moneda} onChange={(e) => setPlata({ moneda: e.currentTarget.value as Moneda })}>
            <option value="EUR">EUR</option>
            <option value="RON">RON</option>
            <option value="GBP">GBP (lire)</option>
            <option value="CHF">CHF (franci)</option>
          </select>
        </Field>
      </div>
      <Field label="Preț scris în mesaj">
        <input value={r.plata.notaPret ?? ''} onInput={(e) => setPlata({ notaPret: e.currentTarget.value || undefined })} />
      </Field>

      <Incasare r={r} />

      {r.textOriginal && (
        <details>
          <summary>Mesajul original</summary>
          <pre>{r.textOriginal}</pre>
        </details>
      )}

      <button class="danger" onClick={sterge}>
        Șterge rezervarea
      </button>
    </Screen>
  );
}
