import type { Solve } from '../types';

/** Un DNF se representa como `Infinity` en los cálculos (siempre es el peor). */
export const DNF = Infinity;

type Timed = Pick<Solve, 'timeMs' | 'penalty'>;

/** Tiempo efectivo de un solve en ms: suma +2, y DNF = `Infinity`. */
export function effectiveTime(solve: Timed): number {
  if (solve.penalty === 'DNF') return DNF;
  if (solve.penalty === '+2') return solve.timeMs + 2000;
  return solve.timeMs;
}

/** Las medias WCA se redondean al centisegundo. */
const roundToCs = (ms: number): number => Math.round(ms / 10) * 10;

/** Cuántos tiempos se descartan por cada lado en una aoN (5 %, mínimo 1): ao5/ao12 → 1, ao100 → 5. */
export function trimCount(n: number): number {
  return Math.max(1, Math.ceil(n * 0.05));
}

/**
 * Media recortada de un grupo de tiempos (ya efectivos).
 * Si hay más DNF que tiempos descartados por el lado malo, el resultado es DNF.
 */
export function trimmedAverage(times: readonly number[]): number {
  const trim = trimCount(times.length);
  const sorted = [...times].sort((a, b) => a - b);
  const kept = sorted.slice(trim, sorted.length - trim);
  if (kept.some((t) => !Number.isFinite(t))) return DNF;
  return roundToCs(kept.reduce((sum, t) => sum + t, 0) / kept.length);
}

/** Media simple estricta (mo3): cualquier DNF hace DNF el resultado. */
export function plainMean(times: readonly number[]): number {
  if (times.some((t) => !Number.isFinite(t))) return DNF;
  return roundToCs(times.reduce((sum, t) => sum + t, 0) / times.length);
}

function lastTimes(solves: readonly Timed[], n: number): number[] | null {
  if (n <= 0 || solves.length < n) return null;
  return solves.slice(-n).map(effectiveTime);
}

/** aoN de los últimos `n` solves, o `null` si no hay suficientes. */
export function averageOf(solves: readonly Timed[], n: number): number | null {
  const times = lastTimes(solves, n);
  return times && n >= 3 ? trimmedAverage(times) : null;
}

/** moN (media sin recorte) de los últimos `n` solves, o `null` si no hay suficientes. */
export function meanOf(solves: readonly Timed[], n: number): number | null {
  const times = lastTimes(solves, n);
  return times ? plainMean(times) : null;
}

/** Mejor single. `null` si no hay solves; DNF si todos son DNF. */
export function best(solves: readonly Timed[]): number | null {
  if (solves.length === 0) return null;
  return Math.min(...solves.map(effectiveTime));
}

/** Peor single (DNF cuenta como peor). `null` si no hay solves. */
export function worst(solves: readonly Timed[]): number | null {
  if (solves.length === 0) return null;
  return Math.max(...solves.map(effectiveTime));
}

function validTimes(solves: readonly Timed[]): number[] {
  return solves.map(effectiveTime).filter(Number.isFinite);
}

/** Media de la sesión excluyendo DNF. `null` si no hay ningún solve válido. */
export function sessionMean(solves: readonly Timed[]): number | null {
  const times = validTimes(solves);
  if (times.length === 0) return null;
  return times.reduce((sum, t) => sum + t, 0) / times.length;
}

/** Mediana de los tiempos válidos (excluye DNF). */
export function median(solves: readonly Timed[]): number | null {
  const times = validTimes(solves).sort((a, b) => a - b);
  if (times.length === 0) return null;
  const mid = Math.floor(times.length / 2);
  return times.length % 2 === 1 ? times[mid]! : (times[mid - 1]! + times[mid]!) / 2;
}

/** Desviación estándar (poblacional) de los tiempos válidos. */
export function standardDeviation(solves: readonly Timed[]): number | null {
  const times = validTimes(solves);
  if (times.length < 2) return null;
  const mean = times.reduce((sum, t) => sum + t, 0) / times.length;
  const variance = times.reduce((sum, t) => sum + (t - mean) ** 2, 0) / times.length;
  return Math.sqrt(variance);
}

/**
 * Valor de la aoN (o moN) terminada en cada solve. Índices sin suficientes solves → `null`.
 */
export function rollingAverages(
  solves: readonly Timed[],
  n: number,
  kind: 'average' | 'mean' = 'average',
): (number | null)[] {
  const times = solves.map(effectiveTime);
  const compute = kind === 'average' ? trimmedAverage : plainMean;
  return times.map((_, i) => (i + 1 < n ? null : compute(times.slice(i + 1 - n, i + 1))));
}

/** Mejor aoN (o moN) de toda la sesión. `null` si no hay suficientes solves. */
export function bestAverage(
  solves: readonly Timed[],
  n: number,
  kind: 'average' | 'mean' = 'average',
): number | null {
  const values = rollingAverages(solves, n, kind).filter((v): v is number => v !== null);
  return values.length === 0 ? null : Math.min(...values);
}

export interface AverageStat {
  label: string;
  current: number | null;
  best: number | null;
}

export interface SessionStats {
  count: number;
  solved: number;
  dnfCount: number;
  plus2Count: number;
  mean: number | null;
  median: number | null;
  stdDev: number | null;
  worst: number | null;
  rows: AverageStat[];
}

export const AVERAGE_SIZES = [5, 12, 50, 100] as const;

/** Resumen completo de una sesión (solves en orden cronológico). */
export function computeStats(solves: readonly Timed[]): SessionStats {
  const last = solves.at(-1);
  const rows: AverageStat[] = [
    { label: 'single', current: last ? effectiveTime(last) : null, best: best(solves) },
    { label: 'mo3', current: meanOf(solves, 3), best: bestAverage(solves, 3, 'mean') },
    ...AVERAGE_SIZES.map((n) => ({
      label: `ao${n}`,
      current: averageOf(solves, n),
      best: bestAverage(solves, n),
    })),
  ];
  const dnfCount = solves.filter((s) => s.penalty === 'DNF').length;
  return {
    count: solves.length,
    solved: solves.length - dnfCount,
    dnfCount,
    plus2Count: solves.filter((s) => s.penalty === '+2').length,
    mean: sessionMean(solves),
    median: median(solves),
    stdDev: standardDeviation(solves),
    worst: worst(solves),
    rows,
  };
}
