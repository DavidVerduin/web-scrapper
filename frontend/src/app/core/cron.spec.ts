import { describe, expect, it } from 'vitest';
import { SCHEDULE_PRESETS, checkCron, cronForPreset, presetFromCron } from './cron';

// Fecha fija para que los cálculos de "próxima ejecución" sean reproducibles.
const NOW = new Date(2027, 0, 1, 1, 0, 0); // 1 ene 2027, 01:00 local

describe('frecuencias habituales', () => {
  it.each([
    ['every-5m', '*/5 * * * *'],
    ['every-15m', '*/15 * * * *'],
    ['every-30m', '*/30 * * * *'],
    ['hourly', '0 * * * *'],
    ['every-2h', '0 */2 * * *'],
    ['every-6h', '0 */6 * * *'],
  ] as const)('%s genera "%s"', (key, cron) => {
    expect(cronForPreset(key)).toBe(cron);
  });

  it('diaria usa la hora elegida', () => {
    expect(cronForPreset('daily', 6)).toBe('0 6 * * *');
  });

  it('sin programación y personalizada no generan cron fijo', () => {
    expect(cronForPreset('none')).toBeNull();
    expect(cronForPreset('custom')).toBeNull();
  });

  it('cada frecuencia fija es aceptada por la validación', () => {
    for (const key of ['every-5m', 'every-15m', 'every-30m', 'hourly', 'every-2h', 'every-6h'] as const) {
      expect(checkCron(cronForPreset(key), NOW).ok).toBe(true);
    }
    expect(checkCron(cronForPreset('daily', 23), NOW).ok).toBe(true);
  });
});

describe('lectura de una expresión guardada', () => {
  it('vacía o nula es sin programación', () => {
    expect(presetFromCron(null).preset).toBe('none');
    expect(presetFromCron('').preset).toBe('none');
    expect(presetFromCron('   ').preset).toBe('none');
  });

  it('reconoce las frecuencias habituales', () => {
    expect(presetFromCron('0 */2 * * *').preset).toBe('every-2h');
    expect(presetFromCron('  */5   * * * *  ').preset).toBe('every-5m');
  });

  it('reconoce "una vez al día" y su hora', () => {
    expect(presetFromCron('0 7 * * *')).toEqual({ preset: 'daily', dailyHour: 7 });
    expect(presetFromCron('0 0 * * *')).toEqual({ preset: 'daily', dailyHour: 0 });
  });

  it('cualquier otra expresión es personalizada', () => {
    expect(presetFromCron('0,30 8-20 * * *').preset).toBe('custom');
    expect(presetFromCron('0 24 * * *').preset).toBe('custom');
  });
});

describe('validación cron en el cliente', () => {
  // Mismos casos que backend/test/cron.validation.test.js
  it.each(['*/5 * * * *', '0 */2 * * *', '0 9 * * 1', '0,30 8-20 * * *', '0 0 29 2 *', '0 9 * * MON-FRI', '0 9 * * 7'])(
    'acepta "%s"',
    (expr) => expect(checkCron(expr, NOW).ok).toBe(true),
  );

  it.each(['', 'no es cron', '* * * *', '* * * * * *', 'every minute', '61 * * * *', '0 9 * * 8', '0 24 * * *', '5-1 * * * *'])(
    'rechaza "%s"',
    (expr) => expect(checkCron(expr, NOW).ok).toBe(false),
  );

  it.each(['* * * * *', '*/1 * * * *', '1,2 * * * *', '0/3 * * * *', '0-9 * * * *'])(
    'rechaza por debajo de 5 minutos: "%s"',
    (expr) => {
      const r = checkCron(expr, NOW);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/5 minutos|no válido|campos|introduzca/);
    },
  );

  it('exactamente 5 minutos es válido (límite inclusivo)', () => {
    expect(checkCron('*/5 * * * *', NOW).ok).toBe(true);
    expect(checkCron('0,5,10 * * * *', NOW).ok).toBe(true);
    expect(checkCron('0,4,10 * * * *', NOW).ok).toBe(false);
  });

  it('el error de intervalo mínimo menciona los 5 minutos', () => {
    const r = checkCron('* * * * *', NOW);
    expect(r).toEqual({ ok: false, error: 'el intervalo mínimo es de 5 minutos' });
  });

  it('indica el campo con valor no válido', () => {
    const r = checkCron('61 * * * *', NOW);
    expect(r).toEqual({ ok: false, error: 'valor no válido en el campo minuto: "61"' });
  });

  it('calcula la próxima ejecución desde el momento indicado', () => {
    const r = checkCron('0 */2 * * *', NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.nextRun?.getTime()).toBe(new Date(2027, 0, 1, 2, 0, 0).getTime());
  });

  it('una expresión que dispara pocas veces (29 feb) se acepta y muestra su próxima ejecución', () => {
    const r = checkCron('0 0 29 2 *', new Date(2027, 5, 1));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.nextRun?.getTime()).toBe(new Date(2028, 1, 29, 0, 0, 0).getTime());
  });
});
