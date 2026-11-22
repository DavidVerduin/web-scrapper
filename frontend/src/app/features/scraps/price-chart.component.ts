import { Component, computed, input, signal } from '@angular/core';
import { SeriesPoint } from '../../core/models';
import { formatDate, formatPrice } from '../../core/format';

const W = 640;
const H = 260;
const PAD = { top: 16, right: 16, bottom: 32, left: 64 };

/**
 * Evolución del precio por ejecución. SVG a mano, sin librerías.
 * Una sola serie: no lleva leyenda (el título la nombra). Etiquetas directas
 * sólo en mínimo y máximo. Tooltip con cursor sobre el punto más cercano.
 * Colores: serie azul (slot 1) y grises neutros sobre la superficie oscura.
 */
@Component({
  selector: 'app-price-chart',
  template: `
    <figure class="chart">
      @if (points().length < 2) {
        <p class="muted">Hace falta al menos dos ejecuciones correctas para ver la evolución.</p>
      } @else {
        <div class="chart-frame" (pointermove)="onMove($event)" (pointerleave)="hover.set(null)">
          <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" [attr.aria-label]="ariaLabel()" preserveAspectRatio="xMidYMid meet">
            @for (t of yTicks(); track t.value) {
              <line class="grid" [attr.x1]="PAD.left" [attr.x2]="W - PAD.right" [attr.y1]="t.y" [attr.y2]="t.y" />
              <text class="tick" x="8" [attr.y]="t.y + 4">{{ fmt(t.value) }}</text>
            }
            <line class="axis" [attr.x1]="PAD.left" [attr.x2]="W - PAD.right" [attr.y1]="H - PAD.bottom" [attr.y2]="H - PAD.bottom" />
            <text class="tick" [attr.x]="PAD.left" [attr.y]="H - 8">{{ firstLabel() }}</text>
            <text class="tick end" [attr.x]="W - PAD.right" [attr.y]="H - 8">{{ lastLabel() }}</text>

            <path class="line" [attr.d]="path()" />

            @if (hover(); as h) {
              <line class="crosshair" [attr.x1]="h.x" [attr.x2]="h.x" [attr.y1]="PAD.top" [attr.y2]="H - PAD.bottom" />
              <circle class="dot" [attr.cx]="h.x" [attr.cy]="h.y" r="5" />
            }

            @for (p of geo(); track p.runId) {
              <circle class="hit" [attr.cx]="p.x" [attr.cy]="p.y" r="12" (pointerenter)="hover.set(p)" />
            }

            @if (minPt(); as m) {
              <text class="label" [attr.x]="m.x" [attr.y]="m.y + 18" text-anchor="middle">Mín {{ fmt(m.value) }}</text>
            }
            @if (maxPt(); as m) {
              <text class="label" [attr.x]="m.x" [attr.y]="m.y - 10" text-anchor="middle">Máx {{ fmt(m.value) }}</text>
            }
          </svg>

          @if (hover(); as h) {
            <div class="tooltip" [style.left.%]="(h.x / W) * 100" [style.top.%]="(h.y / H) * 100">
              <strong>{{ fmt(h.value) }}</strong>
              <span class="muted small">{{ formatDate(h.startedAt) }}</span>
            </div>
          }
        </div>
      }
    </figure>
  `,
  styles: `
    .chart { margin: 0; }
    .chart-frame { position: relative; width: 100%; }
    svg { width: 100%; height: auto; display: block; }
    .grid { stroke: var(--grid); stroke-width: 1; }
    .axis { stroke: var(--axis); stroke-width: 1; }
    .tick { fill: var(--muted); font-size: 12px; }
    .tick.end { text-anchor: end; }
    .label { fill: var(--ink-2); font-size: 12px; }
    .line { fill: none; stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; }
    .crosshair { stroke: var(--axis); stroke-width: 1; stroke-dasharray: 3 3; }
    .dot { fill: var(--series-1); stroke: var(--surface); stroke-width: 2; }
    .hit { fill: transparent; cursor: crosshair; }
    .tooltip {
      position: absolute; transform: translate(-50%, calc(-100% - 12px));
      background: var(--surface-2); border: 1px solid var(--border); border-radius: 6px;
      padding: 6px 10px; display: grid; gap: 2px; pointer-events: none; white-space: nowrap;
    }
  `,
})
export class PriceChartComponent {
  readonly points = input.required<SeriesPoint[]>();
  readonly separator = input<',' | '.'>(',');
  readonly currency = input<string | null>(null);

  readonly W = W;
  readonly H = H;
  readonly PAD = PAD;
  readonly formatDate = formatDate;
  readonly hover = signal<Geo | null>(null);

  readonly fmt = (v: number) => formatPrice(v, this.separator(), this.currency());

  private readonly domain = computed(() => {
    const vals = this.points().map((p) => p.value);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = hi - lo === 0 ? Math.max(Math.abs(hi) * 0.1, 1) : (hi - lo) * 0.1;
    return { lo: lo - pad, hi: hi + pad };
  });

  private readonly tsRange = computed(() => {
    const ts = this.points().map((p) => Date.parse(p.startedAt));
    return { t0: Math.min(...ts), t1: Math.max(...ts) };
  });

  readonly geo = computed<Geo[]>(() => {
    const { lo, hi } = this.domain();
    const { t0, t1 } = this.tsRange();
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;
    return this.points().map((p) => {
      const t = Date.parse(p.startedAt);
      const x = PAD.left + (t1 === t0 ? plotW / 2 : ((t - t0) / (t1 - t0)) * plotW);
      const y = PAD.top + (1 - (p.value - lo) / (hi - lo)) * plotH;
      return { x, y, value: p.value, startedAt: p.startedAt, runId: p.runId };
    });
  });

  readonly path = computed(() =>
    this.geo().map((g, i) => `${i === 0 ? 'M' : 'L'}${g.x.toFixed(1)},${g.y.toFixed(1)}`).join(' '),
  );

  readonly yTicks = computed(() => {
    const { lo, hi } = this.domain();
    const plotH = H - PAD.top - PAD.bottom;
    return [0, 1, 2, 3].map((i) => {
      const value = hi - ((hi - lo) * i) / 3;
      return { value, y: PAD.top + (i / 3) * plotH };
    });
  });

  readonly minPt = computed(() => this.extreme(Math.min));
  readonly maxPt = computed(() => this.extreme(Math.max));

  readonly firstLabel = computed(() => formatDate(this.points()[0]?.startedAt));
  readonly lastLabel = computed(() => formatDate(this.points()[this.points().length - 1]?.startedAt));

  readonly ariaLabel = computed(() => `Evolución del precio en ${this.points().length} ejecuciones`);

  private extreme(pick: (...n: number[]) => number): Geo | null {
    const g = this.geo();
    if (g.length === 0) return null;
    const v = pick(...g.map((x) => x.value));
    return g.find((x) => x.value === v) ?? null;
  }

  /** Punto más cercano en horizontal al cursor (en coordenadas del viewBox). */
  onMove(ev: PointerEvent): void {
    const frame = ev.currentTarget as HTMLElement;
    const svg = frame.querySelector('svg');
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const xView = ((ev.clientX - rect.left) / rect.width) * W;
    let best: Geo | null = null;
    for (const g of this.geo()) {
      if (!best || Math.abs(g.x - xView) < Math.abs(best.x - xView)) best = g;
    }
    this.hover.set(best);
  }
}

export interface Geo {
  x: number;
  y: number;
  value: number;
  startedAt: string;
  runId: number;
}
