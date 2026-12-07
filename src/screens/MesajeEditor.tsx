import { useRef } from 'preact/hooks';
import { MESAJE_IMPLICITE, VARIABILE } from '../contact';
import { Fereastra } from '../fereastra';
import { newId, saveSetari, useStore } from '../store';
import type { MesajSablon } from '../types';
import { Field } from '../ui';

/** Fereastra „Mesaje către pasageri": lista de mesaje, cu variabile care se completează din rezervare. */
export function MesajeManager({ onClose }: { onClose: () => void }) {
  const { setari } = useStore();
  const campuri = useRef(new Map<string, HTMLTextAreaElement>());
  const mesaje = setari.mesaje;
  const salveaza = (urmatoarele: MesajSablon[]) => saveSetari({ ...setari, mesaje: urmatoarele });
  const schimba = (id: string, patch: Partial<MesajSablon>) => salveaza(mesaje.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const muta = (i: number, pas: number) => {
    const l = [...mesaje];
    [l[i], l[i + pas]] = [l[i + pas], l[i]];
    salveaza(l);
  };

  /** Pune variabila la cursorul din textul mesajului. */
  function insereaza(m: MesajSablon, cheie: string) {
    const camp = campuri.current.get(m.id);
    const eticheta = `{${cheie}}`;
    const de = camp?.selectionStart ?? m.text.length;
    const pana = camp?.selectionEnd ?? de;
    schimba(m.id, { text: m.text.slice(0, de) + eticheta + m.text.slice(pana) });
    requestAnimationFrame(() => {
      camp?.focus();
      camp?.setSelectionRange(de + eticheta.length, de + eticheta.length);
    });
  }

  return (
    <Fereastra titlu="Mesaje către pasageri" onClose={onClose}>
      <p class="muted">
        La „Scrie” de pe o rezervare alegi unul dintre aceste mesaje și se deschide WhatsApp cu el. Variabilele (apasă ca să le pui în text) se completează singure din rezervare.
      </p>
      {mesaje.map((m, i) => (
        <div class="card mesaj-editor" key={m.id}>
          <Field label="Titlu">
            <input value={m.titlu} onInput={(e) => schimba(m.id, { titlu: e.currentTarget.value })} />
          </Field>
          <Field label="Text">
            <textarea
              rows={3}
              ref={(el) => {
                if (el) campuri.current.set(m.id, el);
                else campuri.current.delete(m.id);
              }}
              value={m.text}
              onInput={(e) => schimba(m.id, { text: e.currentTarget.value })}
            />
          </Field>
          <div class="variabile">
            {VARIABILE.map((v) => (
              <button key={v.cheie} class="chip" title={`ex.: ${v.exemplu}`} onClick={() => insereaza(m, v.cheie)}>
                {v.eticheta}
              </button>
            ))}
          </div>
          <div class="actiuni">
            <button aria-label="Mută mai sus" disabled={i === 0} onClick={() => muta(i, -1)}>
              ↑
            </button>
            <button aria-label="Mută mai jos" disabled={i === mesaje.length - 1} onClick={() => muta(i, 1)}>
              ↓
            </button>
            <button onClick={() => confirm(`Ștergi mesajul „${m.titlu}”?`) && salveaza(mesaje.filter((x) => x.id !== m.id))}>Șterge</button>
          </div>
        </div>
      ))}
      <div class="row">
        <button onClick={() => salveaza([...mesaje, { id: newId(), titlu: 'Mesaj nou', text: '' }])}>+ Mesaj nou</button>
        <button onClick={() => salveaza(MESAJE_IMPLICITE)}>Mesajele implicite</button>
      </div>
    </Fereastra>
  );
}
