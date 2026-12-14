import { Component, computed, input } from '@angular/core';
import { formatPrice } from '../../core/format';

/**
 * Tarjeta compacta de mínimo y último precio. Formatea con la moneda y el
 * separador decimal del scrap; sin valor muestra un guion.
 */
@Component({
  selector: 'app-price-summary',
  template: `
    <dl class="price-summary">
      <dt class="muted small">Mínimo</dt>
      <dd class="price">{{ minText() }}</dd>
      <dt class="muted small">Último</dt>
      <dd class="price">{{ lastText() }}</dd>
    </dl>
  `,
  styles: `
    .price-summary { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin: 8px 0 0; }
    .price-summary dt { align-self: center; }
    .price-summary dd { margin: 0; font-variant-numeric: tabular-nums; font-weight: 600; }
  `,
})
export class PriceSummaryComponent {
  readonly min = input<number | null>(null);
  readonly last = input<number | null>(null);
  readonly separator = input<',' | '.'>(',');
  readonly currency = input<string | null>(null);

  readonly minText = computed(() => formatPrice(this.min(), this.separator(), this.currency()));
  readonly lastText = computed(() => formatPrice(this.last(), this.separator(), this.currency()));
}
