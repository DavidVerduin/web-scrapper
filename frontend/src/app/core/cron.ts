/**
 * Programación de scraps: frecuencias habituales que se traducen a cron y
 * validación cron en el cliente (misma regla que el backend: ningún par de
 * disparos consecutivos puede estar a menos de 5 minutos).
 *
 * El backend sigue siendo la autoridad: estas funciones sólo sirven para
 * mostrar la frecuencia resultante y los errores antes de guardar.
 */

export const MIN_INTERVAL_MS = 5 * 60 * 1000;

/** Ventana (en días) que se recorre para buscar el intervalo más corto. */
const SCAN_DAYS = 366;

export type SchedulePreset =
  | 'none'
  | 'every-5m'
  | 'every-15m'
  | 'every-30m'
  | 'hourly'
  | 'every-2h'
  | 'every-6h'
  | 'daily'
  | 'custom';

export interface SchedulePresetDef {
  key: SchedulePreset;
  label: string;
  /** Expresión fija; null si depende de otro dato (hora) o no hay cron. */
  cron: string | null;
}

export const SCHEDULE_PRESETS: readonly SchedulePresetDef[] = [
  { key: 'none', label: 'Sin programación (sólo manual)', cron: null },
  { key: 'every-5m', label: 'Cada 5 minutos', cron: '*/5 * * * *' },
  { key: 'every-15m', label: 'Cada 15 minutos', cron: '*/15 * * * *' },
  { key: 'every-30m', label: 'Cada 30 minutos', cron: '*/30 * * * *' },
  { key: 'hourly', label: 'Cada hora', cron: '0 * * * *' },
  { key: 'every-2h', label: 'Cada 2 horas', cron: '0 */2 * * *' },
  { key: 'every-6h', label: 'Cada 6 horas', cron: '0 */6 * * *' },
  { key: 'daily', label: 'Una vez al día a una hora fija', cron: null },
  { key: 'custom', label: 'Personalizada (expresión cron)', cron: null },
];

/** Cron que corresponde a una frecuencia. `daily` usa la hora indicada. */
export function cronForPreset(key: SchedulePreset, dailyHour = 8): string | null {
  if (key === 'daily') return `0 ${dailyHour} * * *`;
  return SCHEDULE_PRESETS.find((p) => p.key === key)?.cron ?? null;
}

/** Normaliza espacios; una expresión vacía o nula es "sin programación". */
function normalize(expr: string | null | undefined): string {
  return (expr ?? '').trim().split(/\s+/).join(' ');
}

/**
 * Frecuencia que representa una expresión guardada. Si no coincide con una
 * frecuencia habitual ni con "una vez al día", se muestra como personalizada.
 */
export function presetFromCron(expr: string | null | undefined): { preset: SchedulePreset; dailyHour: number } {
  const e = normalize(expr);
  if (e === '') return { preset: 'none', dailyHour: 8 };
  const fixed = SCHEDULE_PRESETS.find((p) => p.cron === e);
  if (fixed) return { preset: fixed.key, dailyHour: 8 };
  const daily = /^0 (\d{1,2}) \* \* \*$/.exec(e);
  if (daily && Number(daily[1]) <= 23) return { preset: 'daily', dailyHour: Number(daily[1]) };
  return { preset: 'custom', dailyHour: 8 };
}

export type CronCheck =
  | { ok: true; nextRun: Date | null }
  | { ok: false; error: string };

const FIELD_NAMES = ['minuto', 'hora', 'día del mes', 'mes', 'día de la semana'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

interface FieldSpec {
  min: number;
  max: number;
  names?: string[];
  /** Valor que corresponde al primer nombre (enero = 1, domingo = 0). */
  namesOffset?: number;
}

const SPECS: FieldSpec[] = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12, names: MONTHS, namesOffset: 1 },
  { min: 0, max: 7, names: WEEKDAYS, namesOffset: 0 },
];

function parseValue(token: string, spec: FieldSpec): number | null {
  const t = token.toLowerCase();
  if (/^\d+$/.test(t)) return Number(t);
  if (spec.names) {
    const i = spec.names.indexOf(t);
    if (i >= 0) return i + (spec.namesOffset ?? 0);
  }
  return null;
}

/** Valores que cubre un campo cron, o null si el campo no es válido. */
function parseField(text: string, spec: FieldSpec): Set<number> | null {
  const out = new Set<number>();
  for (const part of text.split(',')) {
    const m = /^(\*|[^/]+)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const [, base, stepText] = m;
    const step = stepText === undefined ? 1 : Number(stepText);
    if (step < 1) return null;
    let lo: number | null;
    let hi: number | null;
    if (base === '*') {
      lo = spec.min;
      hi = spec.max;
    } else if (base.includes('-')) {
      const pieces = base.split('-');
      if (pieces.length !== 2) return null;
      lo = parseValue(pieces[0], spec);
      hi = parseValue(pieces[1], spec);
    } else {
      lo = parseValue(base, spec);
      hi = stepText === undefined ? lo : spec.max;
    }
    if (lo === null || hi === null || lo < spec.min || hi > spec.max || lo > hi) return null;
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

/**
 * Valida una expresión cron de 5 campos y calcula la próxima ejecución.
 * Recorre un año desde `now` buscando el par de disparos consecutivos más
 * cercano; si está por debajo de 5 minutos, la expresión se rechaza.
 */
export function checkCron(expr: string | null | undefined, now: Date = new Date()): CronCheck {
  const e = normalize(expr);
  if (e === '') return { ok: false, error: 'introduzca una expresión cron' };
  const parts = e.split(' ');
  if (parts.length !== 5) {
    return { ok: false, error: 'debe tener 5 campos: minuto hora día mes día-de-la-semana' };
  }

  const sets: Set<number>[] = [];
  for (let i = 0; i < 5; i += 1) {
    const set = parseField(parts[i], SPECS[i]);
    if (!set) return { ok: false, error: `valor no válido en el campo ${FIELD_NAMES[i]}: "${parts[i]}"` };
    sets.push(set);
  }
  // En día de la semana, 7 también es domingo.
  const weekdays = new Set([...sets[4]].map((v) => (v === 7 ? 0 : v)));
  const domStar = parts[2].startsWith('*');
  const dowStar = parts[4].startsWith('*');
  const minutes = [...sets[0]].sort((a, b) => a - b);
  const hours = [...sets[1]].sort((a, b) => a - b);

  const dayMatches = (date: Date): boolean => {
    if (!sets[3].has(date.getMonth() + 1)) return false;
    const domOk = sets[2].has(date.getDate());
    const dowOk = weekdays.has(date.getDay());
    if (domStar && dowStar) return true;
    if (domStar) return dowOk;
    if (dowStar) return domOk;
    return domOk || dowOk; // con ambos campos restringidos, cron usa O
  };

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let nextRun: Date | null = null;
  let previous: number | null = null;
  let shortest = Number.POSITIVE_INFINITY;
  for (let d = 0; d < SCAN_DAYS && shortest >= MIN_INTERVAL_MS; d += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d);
    if (!dayMatches(day)) continue;
    for (const h of hours) {
      for (const m of minutes) {
        const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
        if (t < now.getTime()) continue;
        if (nextRun === null) nextRun = new Date(t);
        if (previous !== null) shortest = Math.min(shortest, t - previous);
        previous = t;
        if (shortest < MIN_INTERVAL_MS) break;
      }
      if (shortest < MIN_INTERVAL_MS) break;
    }
  }

  if (shortest < MIN_INTERVAL_MS) return { ok: false, error: 'el intervalo mínimo es de 5 minutos' };
  return { ok: true, nextRun };
}

/** Próxima ejecución de una expresión guardada, o null si no hay programación. */
export function nextRun(expr: string | null, now: Date = new Date()): string | null {
  const check = checkCron(expr, now);
  return check.ok ? (check.nextRun?.toISOString() ?? null) : null;
}
