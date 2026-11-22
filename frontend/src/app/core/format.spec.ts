import { describe, expect, it } from 'vitest';
import { formatPrice } from './format';

describe('formatPrice', () => {
  it('usa coma decimal y punto de miles con separador ","', () => {
    expect(formatPrice(1234.56, ',', 'EUR')).toBe('1.234,56 EUR');
  });
  it('usa punto decimal y coma de miles con separador "."', () => {
    expect(formatPrice(1234.56, '.', 'USD')).toBe('1,234.56 USD');
  });
  it('sin moneda no añade sufijo', () => {
    expect(formatPrice(12.5, ',')).toBe('12,50');
  });
  it('muestra un guion largo sin valor (nunca un cero)', () => {
    expect(formatPrice(null, ',', 'EUR')).toBe('—');
    expect(formatPrice(undefined, '.')).toBe('—');
  });
  it('formatea negativos y valores pequeños', () => {
    expect(formatPrice(-5, ',')).toBe('-5,00');
    expect(formatPrice(0.5, ',')).toBe('0,50');
  });
});
