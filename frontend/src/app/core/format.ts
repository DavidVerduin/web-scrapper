/** Número con los separadores del scrap: "1.234,56" o "1,234.56". */
export function formatNumber(value: number, separator: ',' | '.', decimals = 2): string {
  const [intPart, decPart] = Math.abs(value).toFixed(decimals).split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, separator === ',' ? '.' : ',');
  return `${value < 0 ? '-' : ''}${grouped}${decPart ? separator + decPart : ''}`;
}

/**
 * Formato de precios según el separador del scrap: "1.234,56 EUR" o "1,234.56 USD".
 * Sin valor muestra un guion largo, nunca un cero engañoso.
 */
export function formatPrice(value: number | null | undefined, separator: ',' | '.', currency?: string | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const num = formatNumber(value, separator);
  return currency ? `${num} ${currency}` : num;
}

/** Fecha corta en la zona del navegador, para tablas y tarjetas. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
}

/** Día sin hora: "23 dic", con el año sólo si no es el actual. */
export function formatDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

/** Momento cercano en palabras: "hoy, 13:31", "ayer, 21:23", "25 dic, 21:23". */
export function formatWhen(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(d) - midnight(now)) / 86_400_000);
  const day = days === 0 ? 'hoy' : days === -1 ? 'ayer' : days === 1 ? 'mañana' : formatDay(iso, now);
  return `${day}, ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Sitio de una URL, sin "www.". */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const RUN_STATUS: Record<string, { label: string; kind: string }> = {
  ok: { label: 'Correcta', kind: 'ok' },
  error: { label: 'Falló', kind: 'bad' },
  running: { label: 'En curso', kind: 'run' },
  skipped: { label: 'Omitida', kind: 'off' },
};

/** Nombre y aspecto del estado de una ejecución. */
export function runStatus(status: string | null): { label: string; kind: string } {
  return status === null ? { label: 'Sin ejecutar', kind: 'off' } : (RUN_STATUS[status] ?? { label: status, kind: 'off' });
}
