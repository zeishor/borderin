import { circuitRetur, linkCircuitLocuri, navigatieAleasa } from './nav';
import { opririRamase } from './preluare';
import { cheieAdresa, linkCircuit } from './ruta';
import type { PlanPreluare, PlanRetur, Rezervare } from './types';

/**
 * Pornește navigația pe toate opririle rămase, în ordinea din plan, până la aeroport.
 * Google Maps primește tot circuitul; Waze primește o singură destinație, deci doar următoarea oprire.
 */
export function ButonCircuit({ plan, rezervari }: { plan: PlanPreluare; rezervari: Rezervare[] }) {
  const nav = navigatieAleasa();
  const ramase = opririRamase(plan, rezervari);
  const { href, taiate } = linkCircuit(ramase, nav);
  const waze = nav === 'waze';
  const eticheta = ramase.length === 0
    ? '🧭 Navighează la aeroport'
    : waze
      ? `🧭 Waze: următoarea oprire (${ramase[0].adresa})`
      : `🧭 Navighează toate opririle (${ramase.length}) până la aeroport`;
  return (
    <>
      <a class="wa circuit" href={href} target="_blank" rel="noopener">
        {eticheta}
      </a>
      {waze && ramase.length > 1 && <p class="muted">Waze acceptă o singură destinație: după fiecare preluare revii aici pentru următoarea. Pentru tot circuitul odată alege Google Maps în Setări.</p>}
      {!waze && taiate > 0 && <p class="muted">Google Maps primește cel mult 9 opriri: ultimele {taiate} nu intră în link.</p>}
    </>
  );
}

/**
 * Circuitul de la retur: doar lăsările, pornind de unde ești (după preluare, de la aeroport). Aeroportul nu intră ca oprire,
 * altfel Maps te trimite înapoi acolo. Cu un plan calculat și la zi, lăsările merg în ordinea cea mai rapidă;
 * fără plan, în ordinea rezervărilor. Preluarea are propriul link.
 */
export function ButonCircuitRetur({ rezervari, plan }: { rezervari: Rezervare[]; plan?: PlanRetur }) {
  const nav = navigatieAleasa();
  const lista = plan ? circuitCalculat(rezervari, plan) : circuitLasari(rezervari);
  const preluari = circuitRetur(rezervari.map((r) => ({ preluare: r.preluare })));
  const { href, taiate } = linkCircuitLocuri(lista, nav);
  const hrefPreluare = preluari.length ? linkCircuitLocuri(preluari, nav).href : undefined;
  if (!href && !hrefPreluare) return null;
  const waze = nav === 'waze';
  return (
    <>
      {hrefPreluare && (
        <a class="wa circuit" href={hrefPreluare} target="_blank" rel="noopener">
          {waze ? `🧭 Waze: ${preluari[0]}` : `🧭 Navighează la preluare (${preluari.join(' + ')})`}
        </a>
      )}
      {href && (
        <a class="wa circuit" href={href} target="_blank" rel="noopener">
          {waze ? `🧭 Waze: ${lista[0]}` : `🧭 Navighează lăsările (${lista.length} ${lista.length === 1 ? 'loc' : 'locuri'}${plan ? ', în ordinea calculată' : ''}) de unde ești`}
        </a>
      )}
      {waze && lista.length > 1 && <p class="muted">Waze acceptă o singură destinație, deci duce la primul loc. Pentru tot circuitul odată alege Google Maps în Setări.</p>}
      {!waze && taiate > 0 && <p class="muted">Google Maps primește cel mult 9 opriri: ultimele {taiate} nu intră în link.</p>}
    </>
  );
}

/** Lăsările în ordinea rezervărilor, fără locurile de preluare. */
export function circuitLasari(rezervari: Rezervare[]): string[] {
  const preluari = circuitRetur(rezervari.map((r) => ({ preluare: r.preluare })));
  return circuitRetur(rezervari.map((r) => ({ lasare: r.lasare }))).filter((l) => !preluari.some((p) => cheieAdresa(p) === cheieAdresa(l)));
}

/** Lăsările în ordinea planului (coordonate când poziția e sigură), apoi lăsările pe care planul nu le cuprinde. Fără locul de preluare. */
export function circuitCalculat(rezervari: Rezervare[], plan: PlanRetur): string[] {
  const cheie = (l: string) => cheieAdresa(l);
  const dinPlan = new Set(plan.opriri.map((o) => o.cheie));
  const preluari = circuitRetur(rezervari.map((r) => ({ preluare: r.preluare })));
  const ordine = plan.opriri.map((o) => (o.punct && !o.aprox ? `${o.punct.lat},${o.punct.lon}` : o.adresa));
  const alte = circuitRetur(rezervari.map((r) => ({ lasare: r.lasare }))).filter((l) => !dinPlan.has(cheie(l)) && !preluari.some((p) => cheie(p) === cheie(l)));
  return [...ordine, ...alte];
}
