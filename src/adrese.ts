// Adresele pe pasager ale unei rezervări de grup, legate de câmpul de preluare/lăsare (opriri separate cu „ + ").
// Planul de rută citește doar acel câmp, așa că el rămâne sursa pentru calcul; aici doar îl construim și îl desfacem.

const PAX = /\s*\(\s*(\d+)\s*pax\s*\)\s*$/i;

/** Desface „A (2 pax) + B" în adrese pe loc: ["A", "A", "B"], completate cu goluri până la `pasageri`. */
export function adreseDinText(text: string | undefined, pasageri: number): string[] {
  const rezultat: string[] = [];
  for (const parte of (text ?? '').split(/\s+\+\s+/)) {
    const t = parte.trim();
    if (!t) continue;
    const m = t.match(PAX);
    const n = m ? Math.max(1, Number(m[1])) : 1;
    for (let i = 0; i < n; i++) rezultat.push(t.replace(PAX, '').trim());
  }
  while (rezultat.length < pasageri) rezultat.push('');
  return rezultat.length > pasageri && rezultat.slice(pasageri).every((x) => !x) ? rezultat.slice(0, pasageri) : rezultat;
}

/**
 * Adresele pe loc → textul de opriri: adresele la fel se grupează („A (2 pax) + B"); locurile goale merg la prima adresă completată.
 * Fără nicio adresă completată întoarce undefined; cu o singură adresă, doar ea, fără „(N pax)".
 */
export function textDinAdrese(adrese: string[]): string | undefined {
  const completate = adrese.map((a) => a.trim());
  const grupe: { adresa: string; n: number }[] = [];
  let goale = 0;
  for (const a of completate) {
    if (!a) {
      goale++;
      continue;
    }
    const g = grupe.find((x) => x.adresa.toLowerCase() === a.toLowerCase());
    if (g) g.n++;
    else grupe.push({ adresa: a, n: 1 });
  }
  if (!grupe.length) return undefined;
  grupe[0].n += goale;
  if (grupe.length === 1) return grupe[0].adresa;
  return grupe.map((g) => (g.n > 1 ? `${g.adresa} (${g.n} pax)` : g.adresa)).join(' + ');
}
