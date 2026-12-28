'use strict';

/** Céntimos exactos: 3278 menos un 5 % son 3114,10, no 3114,0999… */
const clean = (n) => Number(n.toFixed(4));

/**
 * Precio al que salta una regla, o null si aún no tiene con qué comparar.
 * `lowest` es el precio más bajo guardado (sólo cuenta en minimum).
 */
function triggerPrice({ kind = 'fixed', threshold, reference = null }, lowest = null) {
  if (kind === 'fixed') return threshold;
  if (reference === null) return null;
  if (kind === 'percent') return clean(reference * (1 - threshold / 100));
  return lowest === null ? reference : Math.min(reference, lowest);
}

/**
 * Regla de aviso, sin efectos secundarios.
 *   fixed    below: avisa si observed <= threshold   (el valor igual al umbral cuenta)
 *            above: avisa si observed >= threshold
 *   percent  avisa si observed ha bajado un threshold % desde `reference`
 *   minimum  avisa si observed es menor que `reference` y nada guardado es más bajo
 *
 * fixed avisa una vez por cruce: tras avisar queda "desarmada" y sólo vuelve a
 * armarse cuando el valor sale del rango. percent y minimum no lo necesitan: tras
 * avisar, `reference` pasa a ser el precio avisado. Al compararse con él, y no con
 * la lectura anterior, no se pierden ni una bajada lenta ni la que llega antes de
 * `cooldownHours`, durante las que ninguna regla avisa.
 *
 * Devuelve { fire, armed } y, si cambia, `reference`: es lo que debe guardarse.
 */
function evaluateRule(rule, observed, nowMs) {
  const { kind = 'fixed', direction, threshold, reference = null, lowest = null, cooldownHours, armed, lastTriggeredAt } = rule;
  if (observed === null || observed === undefined || !Number.isFinite(observed)) {
    return { fire: false, armed: !!armed };
  }
  const cooldownMs = cooldownHours * 60 * 60 * 1000;
  const cooledDown = !lastTriggeredAt || nowMs - Date.parse(lastTriggeredAt) >= cooldownMs;

  if (kind !== 'fixed') {
    if (reference === null) return { fire: false, armed: true, reference: observed };
    const crossed = observed < reference && observed <= triggerPrice(rule, lowest);
    return crossed && cooledDown ? { fire: true, armed: true, reference: observed } : { fire: false, armed: true };
  }

  const crossed = direction === 'below' ? observed <= threshold : observed >= threshold;
  if (!crossed) return { fire: false, armed: true };
  if (armed && cooledDown) return { fire: true, armed: false };
  return { fire: false, armed: !!armed };
}

module.exports = { evaluateRule, triggerPrice };
