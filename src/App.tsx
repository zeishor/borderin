import { useRoute } from './router';
import { useStore } from './store';
import { useState } from 'preact/hooks';
import { faraContAles, IntrareScreen } from './screens/Intrare';
import { ListaCurse } from './screens/ListaCurse';
import { CursaNoua } from './screens/CursaNoua';
import { CursaScreen } from './screens/CursaScreen';
import { RezervareScreen } from './screens/RezervareScreen';
import { SetariScreen } from './screens/SetariScreen';
import { BiletScreen } from './screens/BiletScreen';
import { DecontScreen } from './screens/DecontScreen';
import { ScanScreen } from './screens/ScanScreen';
import { PlanScreen } from './screens/PlanScreen';
import { DecontIstoric } from './screens/DecontIstoric';
import { DecontLuna } from './screens/DecontLuna';
import { DesemnariScreen } from './screens/DesemnariScreen';
import { useSincronizare } from './whatsapp';
import { BaraLaterala, useEcranLat } from './ui';

/** Rutele care țin de o cursă: pe ecran lat stau lângă lista curselor. */
const RUTE_CURSA = /^\/(?:cursa|rezervare|plan|scaneaza|bilet)\/|^\/cursa-noua$/;

export function App() {
  const { setari } = useStore();
  useSincronizare();
  const [faraCont, setFaraCont] = useState(faraContAles());
  const route = useRoute();
  const lat = useEcranLat();
  if (!setari.contNume && !faraCont) return <IntrareScreen onFaraCont={() => setFaraCont(true)} />;
  if (!lat) return <Ecran route={route} />;
  const cursa = route === '/' || RUTE_CURSA.test(route);
  return (
    <div class="pc">
      <BaraLaterala />
      {cursa ? (
        <div class="pc-doua">
          <div class="pc-lista">
            <ListaCurse />
          </div>
          <div class="pc-detaliu">{route === '/' ? <p class="empty">Alege o cursă din listă.</p> : <Ecran route={route} />}</div>
        </div>
      ) : (
        <div class="pc-un">
          <Ecran route={route} />
        </div>
      )}
    </div>
  );
}

function Ecran({ route }: { route: string }) {

  if (route === '/cursa-noua') return <CursaNoua />;
  if (route === '/desemnari') return <DesemnariScreen />;
  if (route === '/decont') return <DecontScreen />;
  if (route === '/decont-istoric') return <DecontIstoric />;
  if (route === '/decont-luna') return <DecontLuna />;
  const decontCursa = route.match(/^\/decont\/(.+)$/);
  if (decontCursa) return <DecontScreen preselect={decontCursa[1]} />;
  if (route === '/setari') return <SetariScreen />;
  const cursa = route.match(/^\/cursa\/(.+)$/);
  if (cursa) return <CursaScreen id={cursa[1]} />;
  const plan = route.match(/^\/plan\/(.+)$/);
  if (plan) return <PlanScreen id={plan[1]} />;
  const scan = route.match(/^\/scaneaza\/(.+)$/);
  if (scan) return <ScanScreen cursaId={scan[1]} />;
  const bilet = route.match(/^\/bilet\/(.+)$/);
  if (bilet) return <BiletScreen id={bilet[1]} />;
  const rez = route.match(/^\/rezervare\/(.+)$/);
  if (rez) return <RezervareScreen id={rez[1]} />;
  return <ListaCurse />;
}
