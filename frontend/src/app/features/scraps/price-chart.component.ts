import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { SeriesPoint } from '../../core/models';
import { formatDay, formatNumber, formatPrice, formatWhen } from '../../core/format';
import { niceScale } from '../../core/prices';

export interface ChartLine {
  id: number;
  name: string;
  color: string;
  points: SeriesPoint[];
}

export interface Threshold {
  value: number;
  label: string;
  /** El aviso salta al bajar del umbral: el precio está encima y el texto va debajo, o al revés. */
  below: boolean;
}

/** Todo lo leído en una ejecución: es lo que se enseña al pasar por encima. */
interface Reading {
  startedAt: string;
  x: number;
  values: { id: number; name: string; color: string; value: number; y: number }[];
}

const TOP = 14;
const BOTTOM = 28;
const CHAR = 7; // ancho aproximado de un carácter a 12 px

/**
 * Evolución de los precios: una línea por campo sobre un único eje. SVG a mano,
 * sin librerías, dibujado al ancho real para que el texto no encoja en el móvil.
 * El nombre de cada línea va a su derecha cuando cabe; la leyenda son las filas
 * de precios que acompañan al gráfico.
 */
@Component({
  selector: 'app-price-chart',
  template: `
    @if (readings().length < 2) {
      <p class="muted small">La evolución aparecerá cuando haya al menos dos ejecuciones correctas.</p>
    } @else {
      <div class="frame" tabindex="0" role="group" [attr.aria-label]="ariaLabel()"
        (pointermove)="onMove($event)" (pointerleave)="active.set(null)" (blur)="active.set(null)" (keydown)="onKey($event)">
        <svg [attr.width]="width()" [attr.height]="height()" aria-hidden="true">
          @for (t of yTicks(); track t.y) {
            <line class="grid" [attr.x1]="left()" [attr.x2]="right()" [attr.y1]="t.y" [attr.y2]="t.y" />
            <text class="tick" [attr.x]="left() - 10" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text>
          }
          @for (t of xTicks(); track t.x) {
            <text class="tick" [attr.x]="t.x" [attr.y]="height() - 6" [attr.text-anchor]="t.anchor">{{ t.label }}</text>
          }
          @for (t of limits(); track $index) {
            <line class="limit" [attr.x1]="left()" [attr.x2]="right()" [attr.y1]="t.y" [attr.y2]="t.y" />
          }
          @for (t of limits(); track $index) {
            <text class="limit-label" [attr.x]="left() + 4" [attr.y]="t.labelY">{{ t.label }}</text>
          }
          @if (current(); as r) {
            <line class="cursor" [attr.x1]="r.x" [attr.x2]="r.x" [attr.y1]="TOP" [attr.y2]="height() - BOTTOM" />
          }
          @for (l of paths(); track l.id) {
            <path class="line" [attr.d]="l.d" [style.stroke]="l.color" />
            <circle class="dot" [attr.cx]="l.x" [attr.cy]="l.y" r="5" [style.fill]="l.color" />
          }
          @for (l of endLabels(); track l.id) {
            <text class="name" [attr.x]="right() + 12" [attr.y]="l.y + 4">{{ l.name }}</text>
          }
          @if (current(); as r) {
            @for (v of r.values; track v.id) { <circle class="dot" [attr.cx]="r.x" [attr.cy]="v.y" r="5" [style.fill]="v.color" /> }
          }
        </svg>
        @if (current(); as r) {
          <div class="tooltip" role="status" [class.over]="compact()" [class.flip]="!compact() && r.x > width() / 2" [style.left.px]="compact() ? 0 : r.x">
            <span class="muted small">{{ formatWhen(r.startedAt) }}</span>
            @for (v of r.values; track v.id) {
              <span class="reading"><i [style.background]="v.color"></i><strong>{{ fmt(v.value) }}</strong> <span class="muted">{{ v.name }}</span></span>
            }
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .frame { position: relative; border-radius: 8px; touch-action: pan-y; }
    svg { display: block; overflow: visible; }
    text { font: 500 12px var(--body); fill: var(--muted); }
    .tick { font-variant-numeric: tabular-nums; }
    .name { font-weight: 600; fill: var(--text); }
    .grid { stroke: var(--hair); }
    .cursor { stroke: var(--muted); }
    .limit { stroke: var(--muted); stroke-width: 1.5; stroke-dasharray: 5 4; }
    .limit-label { paint-order: stroke; stroke: var(--surface); stroke-width: 5px; stroke-linejoin: round; }
    .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .dot { stroke: var(--surface); stroke-width: 2; }
    .tooltip {
      position: absolute; top: 8px; margin-left: 12px; z-index: 1; display: grid; gap: .3rem; padding: .6rem .8rem;
      background: var(--raised); border-radius: 12px; box-shadow: var(--shadow); pointer-events: none; white-space: nowrap; font-size: .92rem;
    }
    .tooltip.flip { transform: translateX(-100%); margin-left: -12px; }
    .tooltip.over { top: auto; bottom: 100%; margin-left: 0; } /* en el móvil no cabe al lado y el dedo taparía el gráfico */
    .reading { display: flex; align-items: center; gap: .5rem; }
    .reading i { width: 12px; height: 3px; border-radius: 2px; }
  `,
})
export class PriceChartComponent {
  readonly lines = input.required<ChartLine[]>();
  readonly thresholds = input<Threshold[]>([]);
  readonly separator = input<',' | '.'>(',');
  readonly currency = input<string | null>(null);

  readonly TOP = TOP;
  readonly BOTTOM = BOTTOM;
  readonly formatWhen = formatWhen;
  readonly width = signal(720);
  readonly compact = computed(() => this.width() < 560);
  readonly height = computed(() => (this.compact() ? 220 : 280));
  /** Posición de la lectura señalada con el puntero o el teclado. */
  readonly active = signal<number | null>(null);
  readonly current = computed(() => {
    const i = this.active();
    return i === null ? null : (this.readings()[i] ?? null);
  });

  readonly fmt = (v: number) => formatPrice(v, this.separator(), this.currency());

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => { if (host.clientWidth > 0) this.width.set(host.clientWidth); });
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Escala de precios. Un umbral lejano no entra: aplastaría las líneas. */
  private readonly scale = computed(() => {
    const values = this.lines().flatMap((l) => l.points.map((p) => p.value));
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const margin = (hi - lo) * 0.25;
    const near = this.thresholds().map((t) => t.value).filter((v) => v >= lo - margin && v <= hi + margin);
    return niceScale(Math.min(lo, ...near), Math.max(hi, ...near));
  });
  private readonly y = (v: number) => {
    const { lo, hi } = this.scale();
    return TOP + (1 - (v - lo) / (hi - lo)) * (this.height() - TOP - BOTTOM);
  };

  private readonly times = computed(() => {
    const all = this.lines().flatMap((l) => l.points.map((p) => Date.parse(p.startedAt)));
    return { from: Math.min(...all), to: Math.max(...all) };
  });
  private readonly x = (iso: string | number) => {
    const { from, to } = this.times();
    const t = typeof iso === 'number' ? iso : Date.parse(iso);
    return this.left() + (to === from ? 0.5 : (t - from) / (to - from)) * (this.right() - this.left());
  };

  /** Los nombres caben a la derecha si hay sitio y pocas líneas; con una sola sobran. */
  private readonly named = computed(() => this.width() >= 640 && this.lines().length > 1 && this.lines().length <= 4);
  readonly left = computed(() => Math.max(...this.yLabels().map((l) => l.length)) * CHAR + 12);
  readonly right = computed(() => {
    const longest = Math.max(...this.lines().map((l) => short(l.name).length));
    return this.width() - (this.named() ? longest * CHAR + 20 : 8);
  });

  private readonly yLabels = computed(() => {
    const { ticks, step } = this.scale();
    return ticks.map((t) => formatNumber(t, this.separator(), Number.isInteger(step) ? 0 : 2));
  });
  readonly yTicks = computed(() => this.scale().ticks.map((t, i) => ({ y: this.y(t), label: this.yLabels()[i] })));

  /** Marcas a medianoche, cada los días que quepan; con menos de dos días, horas repartidas. */
  readonly xTicks = computed(() => {
    const { from, to } = this.times();
    const n = this.compact() ? 3 : 6;
    const days = (to - from) / 86_400_000;
    if (days < 2) {
      return [from, to].map((t, i) => ({ x: this.x(t), label: formatWhen(new Date(t).toISOString()), anchor: i ? 'end' : 'start' }));
    }
    const ticks: { x: number; label: string; anchor: string }[] = [];
    const day = new Date(from);
    day.setHours(24, 0, 0, 0);
    for (; day.getTime() <= to; day.setDate(day.getDate() + Math.ceil(days / n))) {
      ticks.push({ x: this.x(day.getTime()), label: formatDay(day.toISOString()), anchor: 'middle' });
    }
    return ticks;
  });

  readonly limits = computed(() => {
    const { lo, hi } = this.scale();
    const limits = this.thresholds()
      .filter((t) => t.value >= lo && t.value <= hi)
      .map((t) => ({ ...t, y: this.y(t.value), labelY: this.y(t.value) + (t.below ? 16 : -7) }))
      .sort((a, b) => a.labelY - b.labelY);
    spread(limits, 'labelY');
    return limits;
  });

  readonly paths = computed(() =>
    this.lines().filter((l) => l.points.length > 0).map((l) => {
      const pts = l.points.map((p) => [this.x(p.startedAt), this.y(p.value)] as const);
      const [x, y] = pts[pts.length - 1];
      return { id: l.id, name: l.name, color: l.color, x, y, d: pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('') };
    }),
  );

  /** Nombres al final de cada línea, separados para que no se pisen. */
  readonly endLabels = computed(() => {
    if (!this.named()) return [];
    const labels = this.paths().map((p) => ({ id: p.id, name: short(p.name), y: p.y })).sort((a, b) => a.y - b.y);
    spread(labels, 'y');
    const over = labels.length ? labels[labels.length - 1].y - (this.height() - BOTTOM) : 0;
    return over > 0 ? labels.map((l) => ({ ...l, y: l.y - over })) : labels;
  });

  readonly readings = computed<Reading[]>(() => {
    const byRun = new Map<number, Reading>();
    for (const l of this.lines()) {
      for (const p of l.points) {
        const r = byRun.get(p.runId) ?? { startedAt: p.startedAt, x: this.x(p.startedAt), values: [] };
        r.values.push({ id: l.id, name: l.name, color: l.color, value: p.value, y: this.y(p.value) });
        byRun.set(p.runId, r);
      }
    }
    return [...byRun.entries()].sort(([a], [b]) => a - b).map(([, r]) => r);
  });

  readonly ariaLabel = computed(() =>
    `Evolución de ${this.lines().map((l) => l.name).join(', ')} en ${this.readings().length} ejecuciones. Use las flechas para recorrerlas.`,
  );

  /** Lectura más cercana en horizontal al puntero. */
  onMove(ev: PointerEvent): void {
    const x = ev.clientX - (ev.currentTarget as HTMLElement).getBoundingClientRect().left;
    let best = 0;
    this.readings().forEach((r, i, all) => { if (Math.abs(r.x - x) < Math.abs(all[best].x - x)) best = i; });
    this.active.set(best);
  }

  onKey(ev: KeyboardEvent): void {
    const last = this.readings().length - 1;
    const i = this.active();
    if (ev.key === 'ArrowLeft') this.active.set(i === null ? last : Math.max(0, i - 1));
    else if (ev.key === 'ArrowRight') this.active.set(i === null ? 0 : Math.min(last, i + 1));
    else if (ev.key === 'Escape') this.active.set(null);
    else return;
    ev.preventDefault();
  }
}

/** Baja las etiquetas, ya ordenadas, lo justo para que no se pisen. */
function spread<K extends string>(labels: Record<K, number>[], key: K): void {
  for (let i = 1; i < labels.length; i += 1) labels[i][key] = Math.max(labels[i][key], labels[i - 1][key] + 16) as Record<K, number>[K];
}

function short(name: string): string {
  return name.length > 22 ? `${name.slice(0, 21)}…` : name;
}
