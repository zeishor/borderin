import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/** „2026-11" → „Noiembrie 2026". */
export function numeLuna(luna: string): string {
  const [an, l] = luna.split('-').map(Number);
  const text = new Date(an, l - 1, 1).toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const cheieMemorie = (cheie: string) => `borderin.acordeon.${cheie}`;

function citeste(cheie: string, implicit: boolean): boolean {
  try {
    const v = localStorage.getItem(cheieMemorie(cheie));
    if (v !== null) return v === '1';
  } catch {
    /* fără localStorage */
  }
  return implicit;
}

/**
 * Secțiune care se deschide și se închide dintr-un titlu. Starea se ține minte pe `cheie`, deci acordeoanele pot fi puse unul în altul
 * (Terminate → Decontate → câte o lună) și fiecare își păstrează starea separat.
 */
export function Acordeon(props: { cheie: string; titlu: string; numar?: number; nivel: 1 | 2; deschisImplicit: boolean; children: ComponentChildren }) {
  const [deschis, setDeschis] = useState(() => citeste(props.cheie, props.deschisImplicit));
  const comuta = () => {
    setDeschis(!deschis);
    try {
      localStorage.setItem(cheieMemorie(props.cheie), deschis ? '0' : '1');
    } catch {
      /* nu se mai ține minte */
    }
  };
  return (
    <div class={`acordeon nivel-${props.nivel}`}>
      <button class="acordeon-cap" aria-expanded={deschis} onClick={comuta}>
        <span class="grow">{props.titlu}</span>
        {props.numar !== undefined && <span class="acordeon-numar">{props.numar}</span>}
        <span class="chevron" aria-hidden="true">▶</span>
      </button>
      {deschis && <div class="acordeon-corp">{props.children}</div>}
    </div>
  );
}
