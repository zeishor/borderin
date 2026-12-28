import { useEffect, useState } from 'preact/hooks';
import { Acordeon } from '../acordeon';
import { useStore } from '../store';

interface Utilizator {
  id: string;
  nume: string;
  login: string;
  creat?: number;
  vazutLa?: number;
  admin: boolean;
  dezactivat: boolean;
  whatsapp: boolean;
  octetiDate: number;
  tu: boolean;
}

const mb = (o: number) => (o < 100_000 ? `${Math.max(1, Math.round(o / 1000))} KB` : `${(o / 1_000_000).toFixed(1)} MB`);
const data = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
function vazut(ms?: number): string {
  if (!ms) return 'încă nu a intrat';
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 2) return 'acum';
  if (min < 90) return `acum ${min} min`;
  if (min < 36 * 60) return `acum ${Math.round(min / 60)} h`;
  return `acum ${Math.round(min / 1440)} zile`;
}

/**
 * Administrare: vizibilă doar conturilor cu rol de administrator (dat de pe server, nu din aplicație).
 * Vezi conturile (nu și datele lor), ceri coduri de invitație, resetezi parole, dezactivezi sau ștergi conturi.
 */
export function Administrare() {
  const { setari } = useStore();
  const baza = (setari.waUrl ?? '').replace(/\/$/, '');
  const antet = { Authorization: `Bearer ${setari.waToken}`, 'Content-Type': 'application/json' };
  const [admin, setAdmin] = useState(false);
  const [lista, setLista] = useState<Utilizator[]>([]);
  const [mesaj, setMesaj] = useState<{ titlu: string; valoare: string }>();
  const [eroare, setEroare] = useState<string>();
  const [lucreaza, setLucreaza] = useState(false);

  async function incarca() {
    try {
      const s = await fetch(`${baza}/stare`, { headers: antet, signal: AbortSignal.timeout(8000) });
      if (!s.ok) return;
      const esteAdmin = !!((await s.json()) as { admin?: boolean }).admin;
      setAdmin(esteAdmin);
      if (!esteAdmin) return;
      const r = await fetch(`${baza}/admin/utilizatori`, { headers: antet, signal: AbortSignal.timeout(8000) });
      if (r.ok) setLista(((await r.json()) as { utilizatori: Utilizator[] }).utilizatori);
    } catch {
      /* rămâne ce se vedea; se reîncearcă la reîncărcare */
    }
  }
  useEffect(() => {
    if (baza && setari.waToken) void incarca();
  }, [baza, setari.waToken]);

  /** O acțiune de administrare: îi arată eroarea, apoi reîmprospătează lista. */
  async function cere(cale: string, corp: object): Promise<Record<string, unknown> | undefined> {
    setLucreaza(true);
    setEroare(undefined);
    try {
      const r = await fetch(`${baza}${cale}`, { method: 'POST', headers: antet, body: JSON.stringify(corp), signal: AbortSignal.timeout(15_000) });
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok) {
        setEroare((j.eroare as string) ?? `Serverul a răspuns ${r.status}.`);
        return undefined;
      }
      await incarca();
      return j;
    } catch {
      setEroare('Nu pot ajunge la server.');
      return undefined;
    } finally {
      setLucreaza(false);
    }
  }

  if (!admin) return null;
  const copiaza = (t: string) => void navigator.clipboard?.writeText(t).catch(() => undefined);

  return (
    <Acordeon cheie="auto-admin" nivel={2} titlu="Administrare conturi" deschisImplicit={false}>
      <p class="muted">
        Ești administrator. Vezi conturile care folosesc serverul (nu și datele lor: curse, rezervări, mesaje) și le poți gestiona. Rolul de administrator se
        dă doar de pe server.
      </p>
      <button
        class="primary"
        disabled={lucreaza}
        onClick={async () => {
          const j = await cere('/admin/invitatie', {});
          if (j?.cod) setMesaj({ titlu: 'Cod de invitație (valabil 7 zile, o singură folosință)', valoare: String(j.cod) });
        }}
      >
        Cere un cod de invitație
      </button>
      {mesaj && (
        <div class="card">
          <p class="muted">{mesaj.titlu}. Se arată o singură dată; trimite-l persoanei, care îl scrie în „Cont nou”.</p>
          <p>
            <strong>{mesaj.valoare}</strong>
          </p>
          <button onClick={() => copiaza(mesaj.valoare)}>Copiază</button> <button onClick={() => setMesaj(undefined)}>Gata</button>
        </div>
      )}
      {eroare && <p class="eroare">{eroare}</p>}
      {lista.map((u) => (
        <div class="card" key={u.id}>
          <p>
            <strong>{u.nume}</strong> · {u.login}
            {u.tu && ' (tu)'}
            {u.admin && ' · administrator'}
            {u.dezactivat && ' · dezactivat'}
          </p>
          <p class="muted">
            Creat {data(u.creat)} · văzut {vazut(u.vazutLa)} · WhatsApp {u.whatsapp ? 'asociat' : 'neasociat'} · date pe server {mb(u.octetiDate)}
          </p>
          {!u.tu && (
            <div class="actiuni">
              <button
                disabled={lucreaza}
                onClick={async () => {
                  if (!confirm(`Resetezi parola lui ${u.nume}? Va fi scos de pe toate dispozitivele și va intra cu parola nouă.`)) return;
                  const j = await cere('/admin/parola', { id: u.id });
                  if (j?.parola) setMesaj({ titlu: `Parola nouă pentru ${u.nume}`, valoare: String(j.parola) });
                }}
              >
                Resetează parola
              </button>
              <button
                disabled={lucreaza}
                onClick={async () => {
                  if (!u.dezactivat && !confirm(`Dezactivezi contul lui ${u.nume}? Nu va mai putea intra și WhatsApp-ul lui se oprește; datele rămân pe server.`)) return;
                  await cere('/admin/dezactiveaza', { id: u.id, dezactivat: !u.dezactivat });
                }}
              >
                {u.dezactivat ? 'Reactivează' : 'Dezactivează'}
              </button>
              <button
                disabled={lucreaza}
                onClick={async () => {
                  const scris = prompt(`Ștergi contul lui ${u.nume}? Nu mai poate intra. Datele rămân pe discul serverului, de șters de mână. Scrie numele de intrare (${u.login}) ca să confirmi.`);
                  if (scris === null) return;
                  await cere('/admin/sterge', { id: u.id, confirma: scris.trim() });
                }}
              >
                Șterge
              </button>
            </div>
          )}
        </div>
      ))}
    </Acordeon>
  );
}
