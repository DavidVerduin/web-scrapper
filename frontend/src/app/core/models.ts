export interface User {
  id: number;
  username: string;
}

export type FieldValueType = 'text' | 'price' | 'number';
export type StepAction = 'follow' | 'paginate';

export interface StepDef {
  action: StepAction;
  selector: string;
  max_pages: number;
}

export interface FieldDef {
  /** Identifica un campo ya guardado: al enviarlo, puede cambiar de nombre sin perder su histórico. */
  id?: number | null;
  name: string;
  selector: string;
  attribute: string;
  value_type: FieldValueType;
  is_item_key: boolean;
  is_price_of_interest: boolean;
  /** Lecturas y avisos que se borrarían al quitarlo. Solo al recuperar un scrap. */
  readings?: number;
  alerts?: number;
}

export interface ScrapDef {
  name: string;
  start_url: string;
  cron_expression: string | null;
  enabled: boolean;
  retention_days: number;
  request_delay_ms: number;
  price_decimal_separator: ',' | '.';
  currency: string | null;
  steps: StepDef[];
  fields: FieldDef[];
}

export interface Scrap extends ScrapDef {
  id: number;
  user_id: number;
}

export interface ScrapListItem {
  id: number;
  name: string;
  start_url: string;
  cron_expression: string | null;
  enabled: boolean;
  last_status: string | null;
  last_started_at: string | null;
  price: {
    /** Campo que se muestra: el precio de interés o el primero de tipo precio. */
    field: string | null;
    min: number | null;
    last: number | null;
    currency: string | null;
    separator: ',' | '.';
    /** Últimos valores, del más antiguo al más reciente. */
    trend: number[];
  };
}

export interface ApiErrorBody {
  error: string;
  errors?: { field: string; message: string }[];
}

export interface Summary {
  field: { id: number; name: string } | null;
  currency: string | null;
  separator: ',' | '.';
  runsCount: number;
  observations: number;
  last: number | null;
  min: number | null;
  max: number | null;
  lastRunAt: string | null;
}

export interface SeriesPoint {
  runId: number;
  startedAt: string;
  value: number;
  points: number;
}

/** Evolución de un campo de precio. */
export interface FieldSeries {
  field: { id: number; name: string };
  /** Precio de la última ejecución correcta; null si en ella no apareció. */
  last: number | null;
  min: number | null;
  max: number | null;
  points: SeriesPoint[];
}

export interface RawRow {
  id: number;
  runId: number;
  itemKey: string | null;
  sourceUrl: string;
  capturedAt: string;
  values: Record<string, { raw: string | null; numeric: number | null }>;
}

export interface RunRow {
  id: number;
  status: 'running' | 'ok' | 'error' | 'skipped';
  trigger: 'cron' | 'manual';
  started_at: string;
  finished_at: string | null;
  items_count: number;
  error_message: string | null;
  /** Hay una página guardada: la ejecución leyó el sitio, pero no encontró nada. */
  has_page: boolean;
}

export interface TestResult {
  itemsCount: number;
  pagesFetched: number;
  sample: {
    itemKey: string | null;
    sourceUrl: string;
    values: Record<string, { raw: string | null; numeric: number | null }>;
  }[];
}

export type AlertDirection = 'below' | 'above';
/** Precio fijo, bajada en porcentaje o mínimo histórico. */
export type AlertKind = 'fixed' | 'percent' | 'minimum';

export interface AlertInput {
  /** Campo vigilado; sin él, el precio de interés del scrap. */
  field_id?: number;
  kind: AlertKind;
  direction: AlertDirection;
  /** Precio (fixed) o porcentaje (percent); en minimum no se usa. */
  threshold: number;
  cooldown_hours: number;
  enabled: boolean;
}

export interface AlertRule extends AlertInput {
  id: number;
  scrap_id: number;
  field_id: number;
  last_triggered_at: string | null;
  /** Precio al que saltaría ahora; null si aún no hay ninguno con el que comparar. */
  trigger_price: number | null;
}

export interface TelegramSettings {
  chat_id: string | null;
  enabled: boolean;
  token_configured: boolean;
}
