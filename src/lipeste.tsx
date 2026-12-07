/** Buton care aduce în câmp textul copiat (mesajele din WhatsApp), fără „ține apăsat → Lipește". */
export function ButonLipeste({ onText }: { onText: (text: string) => void }) {
  async function lipeste() {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (t) onText(t);
      else alert('Nu ai nimic copiat.');
    } catch {
      alert('Nu pot citi ce ai copiat. Ține apăsat în câmp și alege Lipește.');
    }
  }
  return <button onClick={lipeste}>📋 Lipește ce am copiat</button>;
}
