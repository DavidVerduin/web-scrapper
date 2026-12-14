import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PriceSummaryComponent } from './price-summary.component';

function render(inputs: { min: number | null; last: number | null; separator?: ',' | '.'; currency?: string | null }) {
  const fixture = TestBed.createComponent(PriceSummaryComponent);
  fixture.componentRef.setInput('min', inputs.min);
  fixture.componentRef.setInput('last', inputs.last);
  fixture.componentRef.setInput('separator', inputs.separator ?? ',');
  fixture.componentRef.setInput('currency', inputs.currency ?? null);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PriceSummaryComponent', () => {
  it('formatea con coma decimal y la moneda del scrap', () => {
    const el = render({ min: 80, last: 1234.5, separator: ',', currency: 'EUR' });
    const values = [...el.querySelectorAll('dd')].map((d) => d.textContent?.trim());
    expect(values).toEqual(['80,00 EUR', '1.234,50 EUR']);
  });

  it('formatea con punto decimal cuando el scrap lo usa', () => {
    const el = render({ min: 80, last: 1234.5, separator: '.', currency: 'USD' });
    const values = [...el.querySelectorAll('dd')].map((d) => d.textContent?.trim());
    expect(values).toEqual(['80.00 USD', '1,234.50 USD']);
  });

  it('sin datos muestra guiones, no ceros', () => {
    const el = render({ min: null, last: null });
    const values = [...el.querySelectorAll('dd')].map((d) => d.textContent?.trim());
    expect(values).toEqual(['—', '—']);
  });
});
