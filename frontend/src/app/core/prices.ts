import { SeriesPoint } from './models';

/** Colores validados para el gráfico; más campos que colores se quedan sin línea. */
export const MAX_LINES = 8;

export type Change =
  | { kind: 'missing' }
  | { kind: 'first' }
  /** `since`: primera lectura con el precio actual. */
  | { kind: 'same'; since: string }
  | { kind: 'down' | 'up'; diff: number; percent: number; since: string };

/** Último cambio de precio: cuánto varió y desde cuándo vale lo que vale ahora. */
export function lastChange(points: SeriesPoint[], last: number | null): Change {
  if (last === null || points.length === 0) return { kind: 'missing' };
  let i = points.length - 1;
  while (i > 0 && points[i - 1].value === last) i -= 1;
  const since = points[i].startedAt;
  if (i === 0) return points.length === 1 ? { kind: 'first' } : { kind: 'same', since };
  const before = points[i - 1].value;
  const diff = last - before;
  return { kind: diff < 0 ? 'down' : 'up', diff: Math.abs(diff), percent: before === 0 ? 0 : Math.abs(diff / before) * 100, since };
}

/** Escala con marcas redondas que contiene [lo, hi]. */
export function niceScale(lo: number, hi: number, count = 4): { lo: number; hi: number; step: number; ticks: number[] } {
  if (lo === hi) {
    const pad = Math.max(Math.abs(hi) * 0.1, 1);
    return niceScale(lo >= 0 ? Math.max(0, lo - pad) : lo - pad, hi + pad, count);
  }
  const rough = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = mag * ([1, 2, 5, 10].find((m) => m * mag >= rough) ?? 10);
  const from = Math.floor(lo / step + 1e-9);
  const to = Math.ceil(hi / step - 1e-9);
  // Se multiplica por el índice para no arrastrar el error de ir sumando decimales.
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
  return { lo: ticks[0], hi: ticks[ticks.length - 1], step, ticks };
}
