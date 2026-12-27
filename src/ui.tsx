import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { back, go, useRoute } from './router';

const TABURI = [
  { ruta: '/', icon: '🚐', nume: 'Curse' },
  { ruta: '/desemnari', icon: '🗒️', nume: 'Desemnări' },
  { ruta: '/decont', icon: '💼', nume: 'Decont' },
  { ruta: '/setari', icon: '⚙️', nume: 'Setări' },
];

/** Ecran lat (PC): meniul trece într-o bară laterală, iar lista curselor stă lângă detaliu. */
const LAT = '(min-width: 1100px)';
export function useEcranLat(): boolean {
  const [lat, setLat] = useState(() => matchMedia(LAT).matches);
  useEffect(() => {
    const m = matchMedia(LAT);
    const pe = () => setLat(m.matches);
    m.addEventListener('change', pe);
    return () => m.removeEventListener('change', pe);
  }, []);
  return lat;
}

/** Secțiunea principală în care se află ruta curentă. */
function sectiune(route: string): string {
  const t = TABURI.find((x) => x.ruta !== '/' && route.startsWith(x.ruta));
  return t ? t.ruta : '/';
}

export function BaraLaterala() {
  const route = useRoute();
  const activa = sectiune(route);
  return (
    <aside class="lateral">
      <div class="lateral-marca">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={36} height={36} />
        <strong>Borderin</strong>
      </div>
      <nav>
        {TABURI.map((t) => (
          <button key={t.ruta} class={activa === t.ruta ? 'lateral-tab activ' : 'lateral-tab'} onClick={() => go(t.ruta)}>
            <span class="tab-icon">{t.icon}</span>
            <span>{t.nume}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}

function Taburi() {
  const route = useRoute();
  return (
    <nav class="taburi">
      {TABURI.map((t) => (
        <button key={t.ruta} class={route === t.ruta ? 'tab activ' : 'tab'} onClick={() => go(t.ruta)}>
          <span class="tab-icon">{t.icon}</span>
          <span>{t.nume}</span>
        </button>
      ))}
    </nav>
  );
}

export function Screen(props: {
  title: string;
  backTo?: string;
  action?: ComponentChildren;
  /** Bara de jos cu secțiunile principale. */
  tabs?: boolean;
  /** Antet cu imaginea Borderin (logo + nume) în loc de titlu. */
  banner?: boolean;
  children: ComponentChildren;
}) {
  return (
    <div class={props.tabs ? 'screen cu-taburi' : 'screen'}>
      <header class={props.banner ? 'bar banner' : 'bar'}>
        {props.backTo !== undefined && (
          <button class="icon" aria-label="Înapoi" onClick={() => back(props.backTo)}>
            ←
          </button>
        )}
        {props.backTo === undefined && !props.banner && (
          <img class="logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={36} height={36} />
        )}
        <h1 class={props.banner ? 'ascuns' : undefined}>{props.title}</h1>
        <div class="bar-action">{props.action}</div>
      </header>
      <main>{props.children}</main>
      {props.tabs && <Taburi />}
    </div>
  );
}

export function Field(props: { label: string; children: ComponentChildren }) {
  return (
    <label class="field">
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}
