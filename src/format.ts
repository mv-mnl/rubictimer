import type { Solve } from './types';

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * Formatea milisegundos como `s.cc` o `m:ss.cc`.
 * Los centisegundos se truncan (como hace la WCA con los singles).
 * `Infinity` representa un DNF.
 */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return 'DNF';
  const totalCs = Math.floor(Math.max(0, ms) / 10);
  const cs = totalCs % 100;
  const totalSeconds = Math.floor(totalCs / 100);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes > 0) return `${minutes}:${pad2(seconds)}.${pad2(cs)}`;
  return `${seconds}.${pad2(cs)}`;
}

/** Formatea un solve con su penalización: `12.34`, `14.34+` o `DNF`. */
export function formatSolve(solve: Pick<Solve, 'timeMs' | 'penalty'>): string {
  if (solve.penalty === 'DNF') return 'DNF';
  if (solve.penalty === '+2') return `${formatMs(solve.timeMs + 2000)}+`;
  return formatMs(solve.timeMs);
}

/** Formatea un resultado estadístico; `null` (no hay suficientes solves) se muestra como `—`. */
export function formatStat(value: number | null): string {
  return value === null ? '—' : formatMs(value);
}
