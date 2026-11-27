import { effectiveTime, rollingAverages } from './averages';
import type { Solve } from '../types';

type Timed = Pick<Solve, 'timeMs' | 'penalty'>;

export interface TrendPoint {
  /** Número de solve en la sesión (1 = el primero). */
  n: number;
  /** Tiempo efectivo, o `null` si fue DNF. */
  time: number | null;
  /** ao5/ao12 terminadas en este solve (`null` si no hay suficientes o son DNF). */
  ao5: number | null;
  ao12: number | null;
}

const finiteOrNull = (v: number | null | undefined): number | null =>
  v === null || v === undefined || !Number.isFinite(v) ? null : v;

/** Serie para la gráfica de evolución: los últimos `limit` solves con sus medias móviles. */
export function trendSeries(solves: readonly Timed[], limit = 100): TrendPoint[] {
  const ao5 = rollingAverages(solves, 5);
  const ao12 = rollingAverages(solves, 12);
  const start = Math.max(0, solves.length - limit);
  return solves.slice(start).map((s, k) => {
    const i = start + k;
    return {
      n: i + 1,
      time: finiteOrNull(effectiveTime(s)),
      ao5: finiteOrNull(ao5[i]),
      ao12: finiteOrNull(ao12[i]),
    };
  });
}

/**
 * Marcas "redondas" para un eje entre `min` y `max` (ms): pasos de 1, 2 o 5 × 10^k.
 * Devuelve las marcas y el rango extendido a ellas.
 */
export function niceTicks(
  min: number,
  max: number,
  target = 4,
): { ticks: number[]; lo: number; hi: number } {
  if (!(max > min)) {
    const pad = Math.max(1000, Math.abs(min) * 0.1);
    return niceTicks(min - pad, max + pad, target);
  }
  const raw = (max - min) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(Math.round(t));
  return { ticks, lo, hi };
}
