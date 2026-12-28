'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');

const IDLE_MS = 30_000;

/** La página no se ha podido analizar dentro de los límites. */
class AnalysisLimitError extends Error {}

/**
 * Analiza páginas en un hilo aparte, con tope de memoria y de tiempo. Una página
 * enorme o preparada para atascar el análisis sólo se lleva por delante ese
 * hilo: el servicio sigue respondiendo y la siguiente página estrena otro.
 *
 * Hay un único hilo y las páginas esperan turno, para que el gasto máximo de
 * memoria no dependa de cuántos scraps coincidan. Tras un rato sin uso se cierra.
 */
function createAnalyzer({ timeoutMs = 30_000, memoryMb = 512 } = {}) {
  let worker = null;
  let idle = null;
  let turn = Promise.resolve();

  async function close() {
    clearTimeout(idle);
    const w = worker;
    worker = null;
    await w?.terminate();
  }

  function start() {
    const w = new Worker(path.join(__dirname, 'worker.js'), { resourceLimits: { maxOldGenerationSizeMb: memoryMb } });
    // Siempre a la escucha: un fallo del hilo en reposo tampoco puede tumbar el servicio.
    w.on('error', () => { if (worker === w) worker = null; });
    return w;
  }

  function run(page) {
    clearTimeout(idle);
    worker ??= start();
    const w = worker;
    w.ref();
    return new Promise((resolve, reject) => {
      // Se quitan uno a uno: removeAllListeners() se lleva también los internos
      // de Node y el hilo dejaría de recibir respuestas.
      const release = () => {
        clearTimeout(timer);
        w.off('message', onMessage);
        w.off('error', onError);
        w.unref(); // en reposo no impide que el proceso termine
      };
      const onMessage = ({ result, error }) => {
        release();
        idle = setTimeout(close, IDLE_MS);
        idle.unref();
        if (error === undefined) resolve(result);
        else reject(new Error(error));
      };
      // El turno no pasa a la siguiente página hasta que el hilo ha soltado la memoria.
      const discard = (err) => {
        release();
        close().then(() => reject(err), () => reject(err));
      };
      const onError = (err) => discard(
        err.code === 'ERR_WORKER_OUT_OF_MEMORY' ? new AnalysisLimitError('necesita demasiada memoria para analizarse') : err,
      );
      const timer = setTimeout(() => discard(new AnalysisLimitError('ha tardado demasiado en analizarse')), timeoutMs);
      w.on('message', onMessage);
      w.on('error', onError);
      w.postMessage(page);
    });
  }

  function analyze(page) {
    const result = turn.then(() => run(page));
    turn = result.catch(() => {});
    return result;
  }

  return { analyze, close };
}

module.exports = { createAnalyzer, AnalysisLimitError };
