import { Component, computed, input, signal } from '@angular/core';
import { AlertRule, FieldSeries } from '../../core/models';
import { formatDay, formatNumber, formatPrice } from '../../core/format';
import { MAX_LINES, lastChange } from '../../core/prices';
import { ChartLine, PriceChartComponent } from './price-chart.component';

/**
 * Precios de un scrap: una fila por campo, con lo que vale ahora, cuánto cambió
 * y dónde cae entre su mínimo y su máximo. Las filas hacen de leyenda del
 * gráfico y muestran u ocultan su línea. El color es del campo, no de su puesto.
 */
@Component({
  selector: 'app-price-board',
  imports: [PriceChartComponent],
  template: `
    <ul>
      @for (r of rows(); track r.id) {
        <li>
          <div class="head">
            @if (r.color && rows().length > 1) {
              <button type="button" class="key" [attr.aria-pressed]="!r.hidden" [title]="r.hidden ? 'Mostrar en el gráfico' : 'Ocultar en el gráfico'" (click)="toggle(r.id)">
                <i [style.--c]="r.color" [class.off]="r.hidden"></i>{{ r.name }}
              </button>
            } @else {
              <span class="key">{{ r.name }}</span>
            }
            @if (r.id === mainId() && rows().length > 1) { <span class="badge">Precio de interés</span> }
          </div>
          <strong class="num value">{{ r.value }}</strong>
          <span class="change" [class]="r.change.kind">{{ r.change.text }}</span>
          @if (r.range; as g) {
            <div class="range">
              <span>Mín. {{ g.min }}</span>
              <span class="track"><i [style.left.%]="g.at"></i></span>
              <span>Máx. {{ g.max }}</span>
            </div>
          }
        </li>
      }
    </ul>
    <app-price-chart [lines]="lines()" [thresholds]="thresholds()" [separator]="separator()" [currency]="currency()" />
  `,
  styles: `
    :host { display: grid; gap: 1.4rem; grid-template-columns: minmax(0, 1fr); }
    li { display: grid; grid-template-columns: minmax(0, 1.3fr) auto minmax(0, 1.2fr) minmax(0, 1.5fr); gap: .3rem 1.5rem; align-items: center; padding: .8rem 0; border-top: 1px solid var(--hair); }
    li:first-child { border-top: 0; padding-top: 0; }
    .head { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .7rem; min-width: 0; }
    .key { display: inline-flex; align-items: center; gap: .6rem; min-height: 32px; padding: 0; border: 0; background: none; font-weight: 600; text-align: left; border-radius: 6px; }
    .key i { width: 18px; height: 4px; border-radius: 2px; background: var(--c); flex: none; }
    .key i.off { background: none; box-shadow: inset 0 0 0 1px var(--muted); }
    .key[aria-pressed="false"] { color: var(--muted); }
    .value { font-size: 1.5rem; text-align: right; font-variant-numeric: tabular-nums; }
    .change { color: var(--muted); font-size: .92rem; }
    .change.down { color: var(--good); }
    .change.up, .change.missing { color: var(--warn); }
    .range { display: grid; grid-template-columns: auto minmax(40px, 1fr) auto; gap: .6rem; align-items: center; color: var(--muted); font-size: .85rem; font-variant-numeric: tabular-nums; }
    .track { position: relative; height: 4px; border-radius: 2px; background: var(--raised); }
    .track i { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px; border-radius: 50%; background: var(--text); border: 2px solid var(--surface); }
    @media (max-width: 899px) {
      li { grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
      .value { font-size: 1.3rem; }
      .change, .range { grid-column: 1 / -1; }
    }
  `,
})
export class PriceBoardComponent {
  readonly series = input.required<FieldSeries[]>();
  /** Campo de interés del scrap. */
  readonly mainId = input<number | null>(null);
  readonly alerts = input<AlertRule[]>([]);
  readonly separator = input<',' | '.'>(',');
  readonly currency = input<string | null>(null);

  private readonly hidden = signal<ReadonlySet<number>>(new Set());

  readonly rows = computed(() =>
    this.series().map((s, i) => ({
      id: s.field.id,
      name: s.field.name,
      color: i < MAX_LINES ? `var(--series-${i + 1})` : null,
      hidden: this.hidden().has(s.field.id),
      value: this.fmt(s.last),
      change: this.describe(s),
      range: s.last !== null && s.min !== null && s.max !== null && s.max > s.min
        ? { min: formatNumber(s.min, this.separator()), max: formatNumber(s.max, this.separator()), at: ((s.last - s.min) / (s.max - s.min)) * 100 }
        : null,
    })),
  );

  readonly lines = computed<ChartLine[]>(() => {
    const rows = this.rows();
    return this.series().flatMap((s, i) => {
      const { color, hidden } = rows[i];
      return color && !hidden ? [{ id: s.field.id, name: s.field.name, color, points: s.points }] : [];
    });
  });

  /** Umbrales de los avisos activos cuyas líneas están a la vista. */
  readonly thresholds = computed(() =>
    this.alerts().flatMap((a) => {
      const line = this.lines().find((l) => l.id === a.field_id);
      if (!a.enabled || !line || a.trigger_price === null) return [];
      return [{ value: a.trigger_price, label: `Aviso de ${line.name}: ${this.fmt(a.trigger_price)}`, below: a.direction === 'below' }];
    }),
  );

  /** Muestra u oculta una línea; al ocultar la última vuelven todas. */
  toggle(id: number): void {
    const next = new Set(this.hidden());
    if (!next.delete(id)) next.add(id);
    const drawable = this.rows().filter((r) => r.color);
    this.hidden.set(drawable.every((r) => next.has(r.id)) ? new Set() : next);
  }

  private fmt(v: number | null): string {
    return formatPrice(v, this.separator(), this.currency());
  }

  private describe(s: FieldSeries): { kind: string; text: string } {
    const c = lastChange(s.points, s.last);
    switch (c.kind) {
      case 'missing': return { kind: c.kind, text: s.points.length ? 'No apareció en la última lectura' : 'Sin datos todavía' };
      case 'first': return { kind: c.kind, text: 'Primera lectura' };
      case 'same': return { kind: c.kind, text: `Sin cambios desde el ${formatDay(c.since)}` };
      default: return {
        kind: c.kind,
        text: `${c.kind === 'down' ? '▼ Bajó' : '▲ Subió'} ${this.fmt(c.diff)} (${formatNumber(c.percent, this.separator(), 1)} %) el ${formatDay(c.since)}`,
      };
    }
  }
}
