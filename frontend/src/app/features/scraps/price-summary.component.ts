import { Component, computed, input } from '@angular/core';
import { formatPrice } from '../../core/format';

/**
 * Último precio y mínimo de una tarjeta. Formatea con la moneda y el
 * separador decimal del scrap; sin valor muestra un guion.
 */
@Component({
  selector: 'app-price-summary',
  template: `
    <dl>
      <div class="last"><dt>Último</dt><dd class="num">{{ lastText() }}</dd></div>
      <div><dt>Mínimo</dt><dd class="num">{{ minText() }}</dd></div>
    </dl>
  `,
  styles: `
    dl { display: grid; gap: .3rem; }
    div { display: flex; align-items: baseline; gap: .6rem; }
    dt { color: var(--muted); font-size: .9rem; min-width: 3.6rem; }
    dd { font-variant-numeric: tabular-nums; font-size: 1.05rem; }
    .last dd { font-size: 1.6rem; }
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
