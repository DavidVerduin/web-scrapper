'use strict';

/**
 * Regla de aviso, sin efectos secundarios.
 *   below: avisa si observed <= threshold   (el valor igual al umbral cuenta)
 *   above: avisa si observed >= threshold
 *
 * Un aviso por cruce: tras avisar, la regla queda "desarmada" y sólo vuelve a
 * armarse cuando el valor sale del rango. Además, nunca se avisa antes de
 * `cooldownHours` desde el último aviso.
 *
 * Devuelve { fire, armed }: `armed` es el estado que debe guardarse.
 */
function evaluateRule({ direction, threshold, cooldownHours, armed, lastTriggeredAt }, observed, nowMs) {
  if (observed === null || observed === undefined || !Number.isFinite(observed)) {
    return { fire: false, armed: !!armed };
  }
  const crossed = direction === 'below' ? observed <= threshold : observed >= threshold;
  if (!crossed) return { fire: false, armed: true };

  const cooldownMs = cooldownHours * 60 * 60 * 1000;
  const cooledDown = !lastTriggeredAt || nowMs - Date.parse(lastTriggeredAt) >= cooldownMs;
  if (armed && cooledDown) return { fire: true, armed: false };
  return { fire: false, armed: !!armed };
}

module.exports = { evaluateRule };
