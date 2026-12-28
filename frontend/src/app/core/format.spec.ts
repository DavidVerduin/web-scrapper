import { describe, expect, it } from 'vitest';
import { formatDay, formatPrice, formatWhen } from './format';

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

describe('formatWhen', () => {
  const now = new Date(2026, 11, 28, 14, 0);
  const at = (day: number, h: number) => new Date(2026, 11, day, h, 5).toISOString();
  it('nombra los días cercanos y pone fecha a los demás', () => {
    expect(formatWhen(at(28, 9), now)).toBe('hoy, 09:05');
    expect(formatWhen(at(27, 23), now)).toBe('ayer, 23:05');
    expect(formatWhen(at(29, 0), now)).toBe('mañana, 00:05');
    expect(formatWhen(at(25, 21), now)).toBe('25 dic, 21:05');
    expect(formatWhen(null, now)).toBe('—');
  });
  it('añade el año sólo si no es el actual', () => {
    expect(formatDay(new Date(2025, 11, 25).toISOString(), now)).toContain('2025');
    expect(formatDay(at(25, 9), now)).not.toContain('2026');
  });
});
