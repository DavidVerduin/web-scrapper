import { describe, expect, it } from 'vitest';
import { lastChange, niceScale } from './prices';

const series = (...values: number[]) => values.map((value, i) => ({ runId: i, startedAt: `2026-12-2${i}T09:00:00Z`, value, points: 1 }));

describe('lastChange', () => {
  it('si el precio nunca cambió, cuenta desde la primera lectura', () => {
    expect(lastChange(series(10, 10, 10), 10)).toEqual({ kind: 'same', since: '2026-12-20T09:00:00Z' });
  });
  it('dice cuánto varió y desde cuándo, aunque después se haya repetido', () => {
    expect(lastChange(series(200, 150, 150), 150)).toEqual({ kind: 'down', diff: 50, percent: 25, since: '2026-12-21T09:00:00Z' });
    expect(lastChange(series(100, 110), 110)).toEqual({ kind: 'up', diff: 10, percent: 10, since: '2026-12-21T09:00:00Z' });
  });
  it('distingue una primera lectura de un campo que no apareció', () => {
    expect(lastChange(series(10), 10).kind).toBe('first');
    expect(lastChange(series(10, 12), null).kind).toBe('missing');
    expect(lastChange([], null).kind).toBe('missing');
  });
});

describe('niceScale', () => {
  it('usa marcas redondas que contienen los datos', () => {
    expect(niceScale(1590, 3349).ticks).toEqual([1500, 2000, 2500, 3000, 3500]);
    expect(niceScale(0.12, 0.31).ticks).toEqual([0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
  });
  it('un precio que no se mueve queda dentro de la escala, no en un borde', () => {
    for (const v of [3278, 0, 0.5, -4]) {
      const { lo, hi } = niceScale(v, v);
      expect(hi).toBeGreaterThan(v);
      expect(lo).toBeLessThanOrEqual(v);
    }
    expect(niceScale(3278, 3278).lo).toBeLessThan(3278);
  });
});
