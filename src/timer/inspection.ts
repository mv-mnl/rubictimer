import type { Penalty } from '../types';

export const INSPECTION_MS = 15_000;
export const PLUS2_LIMIT_MS = 17_000;
export const WARNING_8S_MS = 8_000;
export const WARNING_12S_MS = 12_000;

/** Penalización WCA según el tiempo de inspección usado al empezar el solve. */
export function inspectionPenalty(elapsedMs: number): Penalty {
  if (elapsedMs <= INSPECTION_MS) return 'none';
  if (elapsedMs <= PLUS2_LIMIT_MS) return '+2';
  return 'DNF';
}

export type InspectionWarning = 'none' | '8s' | '12s';

export function inspectionWarning(elapsedMs: number): InspectionWarning {
  if (elapsedMs >= WARNING_12S_MS) return '12s';
  if (elapsedMs >= WARNING_8S_MS) return '8s';
  return 'none';
}

/** Texto a mostrar durante la inspección: cuenta regresiva 15…1, luego `+2` y `DNF`. */
export function inspectionLabel(elapsedMs: number): string {
  if (elapsedMs < INSPECTION_MS) return String(15 - Math.floor(elapsedMs / 1000));
  return inspectionPenalty(elapsedMs) === '+2' ? '+2' : 'DNF';
}
