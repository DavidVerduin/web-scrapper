import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AlertRule, FieldSeries } from '../../core/models';
import { PriceBoardComponent } from './price-board.component';

const series = (id: number, name: string, values: number[], last: number | null = values[values.length - 1]): FieldSeries => ({
  field: { id, name },
  last,
  min: Math.min(...values),
  max: Math.max(...values),
  points: values.map((value, i) => ({ runId: i + 1, startedAt: `2026-12-2${i}T09:00:00Z`, value, points: 1 })),
});
const rule = (field_id: number, threshold: number, enabled = true): AlertRule =>
  ({ id: threshold, scrap_id: 1, field_id, kind: 'fixed', direction: 'below', threshold, trigger_price: threshold, enabled, cooldown_hours: 24, last_triggered_at: null });

describe('PriceBoardComponent', () => {
  let fixture: ComponentFixture<PriceBoardComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const texts = (sel: string) => [...el().querySelectorAll(sel)].map((e) => e.textContent?.trim());
  const set = (inputs: Record<string, unknown>) => {
    Object.entries(inputs).forEach(([k, v]) => fixture.componentRef.setInput(k, v));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(PriceBoardComponent);
    set({ series: [series(4, 'Desayuno', [1700, 1666, 1666]), series(6, 'Todo Incluido', [3278, 3278, 3278])], mainId: 6, currency: 'EUR' });
  });

  it('muestra todos los campos de precio con su valor y su último cambio', () => {
    expect(texts('.value')).toEqual(['1.666,00 EUR', '3.278,00 EUR']);
    expect(texts('.change')).toEqual(['▼ Bajó 34,00 EUR (2,0 %) el 21 dic', 'Sin cambios desde el 20 dic']);
    expect(el().querySelector('li:nth-child(2) .badge')?.textContent).toBe('Precio de interés');
    expect(el().querySelectorAll('.range').length, 'sin variación no hay rango que enseñar').toBe(1);
  });

  it('dibuja una línea por campo, y al ocultar una las demás conservan su color', () => {
    const strokes = () => [...el().querySelectorAll<SVGElement>('path.line')].map((p) => p.style.stroke);
    expect(strokes()).toEqual(['var(--series-1)', 'var(--series-2)']);
    (el().querySelector('.key') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(strokes()).toEqual(['var(--series-2)']);
    expect(el().querySelector('.key')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('al ocultar la última línea vuelven todas: el gráfico nunca queda vacío', () => {
    [0, 1].forEach((i) => { (el().querySelectorAll('.key')[i] as HTMLButtonElement).click(); fixture.detectChanges(); });
    expect(el().querySelectorAll('path.line').length).toBe(2);
  });

  it('marca el umbral de un aviso activo si está cerca de los precios', () => {
    set({ alerts: [rule(6, 1900)] });
    expect(texts('.limit-label')).toEqual(['Aviso de Todo Incluido: 1.900,00 EUR']);
    set({ alerts: [rule(6, 1900, false)] });
    expect(texts('.limit-label')).toEqual([]);
    set({ alerts: [rule(6, 10)] });
    expect(texts('.limit-label'), 'un umbral lejano aplastaría las líneas').toEqual([]);
  });

  it('las etiquetas de dos avisos muy próximos no se pisan', () => {
    set({ alerts: [rule(6, 3250), { ...rule(6, 5), kind: 'percent', trigger_price: 3245 }, { ...rule(6, 7), kind: 'percent', trigger_price: null }] });
    const ys = [...el().querySelectorAll('.limit-label')].map((t) => Number(t.getAttribute('y')));
    expect(ys.length).toBe(2);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(16);
  });

  it('un campo que no apareció en la última lectura lo dice, sin inventar un precio', () => {
    set({ series: [series(4, 'Desayuno', [1700, 1666], null)] });
    expect(texts('.value')).toEqual(['—']);
    expect(texts('.change')).toEqual(['No apareció en la última lectura']);
  });

  it('las flechas recorren las lecturas y enseñan todos los precios de cada una', () => {
    const frame = el().querySelector('.frame') as HTMLElement;
    frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    expect(texts('.reading strong')).toEqual(['1.700,00 EUR', '3.278,00 EUR']);
    frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el().querySelector('.tooltip')).toBeNull();
  });

  it('con una sola lectura no hay gráfico, y se explica', () => {
    set({ series: [series(4, 'Desayuno', [1666])] });
    expect(el().querySelector('svg')).toBeNull();
    expect(el().textContent).toContain('al menos dos ejecuciones');
  });
});
