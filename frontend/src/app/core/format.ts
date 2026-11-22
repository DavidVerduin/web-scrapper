/**
 * Formato de precios según el separador del scrap: "1.234,56 EUR" o "1,234.56 USD".
 * Sin valor muestra un guion largo, nunca un cero engañoso.
 */
export function formatPrice(value: number | null | undefined, separator: ',' | '.', currency?: string | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const [intPart, decPart] = Math.abs(value).toFixed(2).split('.');
  const thousands = separator === ',' ? '.' : ',';
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  const sign = value < 0 ? '-' : '';
  const num = `${sign}${grouped}${separator}${decPart}`;
  return currency ? `${num} ${currency}` : num;
}

/** Fecha corta en la zona del navegador, para tablas y tarjetas. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
}
