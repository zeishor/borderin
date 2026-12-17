/**
 * Textul primit prin „Distribuie" din WhatsApp: aplicația instalată se deschide cu `?text=…`.
 * Se citește o singură dată, la pornire, iar adresa se curăță și se trece pe ecranul „Cursă nouă".
 */
let text: string | undefined = citeste();

function citeste(): string | undefined {
  try {
    const p = new URLSearchParams(location.search);
    const primit = (p.get('text') || p.get('title') || '').trim();
    if (!primit) return undefined;
    history.replaceState(null, '', `${location.pathname}#/cursa-noua`);
    return primit;
  } catch {
    return undefined;
  }
}

/** Întoarce textul distribuit și îl uită, ca să nu reapară la următoarea deschidere a ecranului. */
export function consumaTextPartajat(): string | undefined {
  const t = text;
  text = undefined;
  return t;
}

/** Pregătește un text pentru ecranul „Cursă nouă” (ex. rezervări primite automat de la dispecer). */
export function seteazaTextPartajat(t: string): void {
  text = t;
}
