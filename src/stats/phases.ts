import type { PracticeMethod } from '../practice/methods';
import type { Solve } from '../types';

type PhaseSolve = Pick<Solve, 'penalty' | 'splits' | 'method'>;

/** Mínimo de solves por fases antes de dar una recomendación. */
export const MIN_SOLVES_FOR_ADVICE = 5;

/** Tamaño de la ventana "reciente" por fase (media de los últimos N). */
export const RECENT_WINDOW = 5;

/** Diferencia de share (puntos porcentuales) a partir de la cual una fase se considera lenta. */
const FOCUS_THRESHOLD = 0.02;

/** Convierte tiempos acumulados (fin de cada fase) en duraciones por fase. */
export function phaseDurations(splits: readonly number[]): number[] {
  return splits.map((t, i) => t - (i === 0 ? 0 : splits[i - 1]!));
}

export interface PhaseStat {
  name: string;
  last: number | null;
  mean: number | null;
  best: number | null;
  /** Media de los últimos `RECENT_WINDOW` solves, o `null` si aún no hay tantos. */
  recent: number | null;
  /** Duraciones de la fase en cada solve válido, del más antiguo al más reciente. */
  history: number[];
  /** Desviación estándar: mide la consistencia de la fase. */
  stdDev: number | null;
  /** Fracción del tiempo total medio que ocupa la fase. */
  share: number | null;
  /** Fracción de referencia para el método. */
  reference: number;
}

export interface PhaseFocus {
  index: number;
  name: string;
  /** Cuánto se pasa de la referencia (fracción, p. ej. 0.08 = 8 puntos). */
  excessShare: number;
  /** Tiempo medio que se ahorraría al llevar la fase a su proporción de referencia. */
  excessMs: number;
  tip: string;
}

export interface PhaseAnalysis {
  /** Solves válidos (no DNF) con fases de este método. */
  count: number;
  phases: PhaseStat[];
  /** Suma de los mejores tiempos de cada fase: el solve "ideal" combinando tus mejores fases. */
  sumOfBest: number | null;
  /** Fase en la que más conviene practicar, o `null` si no hay datos suficientes o todo está equilibrado. */
  focus: PhaseFocus | null;
}

function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: readonly number[]): number | null {
  const m = mean(values);
  if (m === null || values.length < 2) return null;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / values.length);
}

/** Solves de la sesión que tienen las fases completas de este método (sin DNF). */
export function phaseSolves<T extends PhaseSolve>(
  solves: readonly T[],
  method: PracticeMethod,
): T[] {
  return solves.filter(
    (s) =>
      s.method === method.id && s.penalty !== 'DNF' && s.splits?.length === method.phases.length,
  );
}

/**
 * Estadísticas por fase y recomendación de dónde practicar.
 * Las penalizaciones +2 no se atribuyen a ninguna fase (se usan los tiempos crudos).
 */
export function analyzePhases(
  solves: readonly PhaseSolve[],
  method: PracticeMethod,
): PhaseAnalysis {
  const valid = phaseSolves(solves, method);
  const durations = valid.map((s) => phaseDurations(s.splits!));

  const phases: PhaseStat[] = method.phases.map((name, i) => {
    const values = durations.map((d) => d[i]!);
    return {
      name,
      last: values.at(-1) ?? null,
      mean: mean(values),
      best: values.length === 0 ? null : Math.min(...values),
      recent: values.length < RECENT_WINDOW ? null : mean(values.slice(-RECENT_WINDOW)),
      history: values,
      stdDev: stdDev(values),
      share: null,
      reference: method.reference[i] ?? 0,
    };
  });

  const total = phases.reduce((sum, p) => sum + (p.mean ?? 0), 0);
  if (total > 0) for (const p of phases) p.share = (p.mean ?? 0) / total;

  let focus: PhaseFocus | null = null;
  if (valid.length >= MIN_SOLVES_FOR_ADVICE && total > 0) {
    for (const [index, p] of phases.entries()) {
      const excess = (p.share ?? 0) - p.reference;
      if (excess > FOCUS_THRESHOLD && (focus === null || excess > focus.excessShare)) {
        focus = {
          index,
          name: p.name,
          excessShare: excess,
          excessMs: excess * total,
          tip: method.tips[index] ?? '',
        };
      }
    }
  }

  const sumOfBest = valid.length === 0 ? null : phases.reduce((sum, p) => sum + (p.best ?? 0), 0);

  return { count: valid.length, phases, sumOfBest, focus };
}
