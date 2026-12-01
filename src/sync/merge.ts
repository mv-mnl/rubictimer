import { mergeAlgPrefs } from '../algorithms/trainer';
import type { AppData, Session } from '../storage/sessions';
import type { Solve } from '../types';

/**
 * Combina dos versiones de los datos (p. ej. la del servidor y la local cuando
 * ambas cambiaron a la vez). Une sesiones y solves por `id`; si un solve está
 * en las dos, gana la versión de `preferred` (la que el usuario acaba de editar).
 * Los ajustes y la sesión actual se toman de `preferred`.
 *
 * Limitación conocida: no hay "lápidas", así que un solve borrado en un
 * navegador mientras el otro añadía solves sin sincronizar puede reaparecer.
 */
export function mergeAppData(other: AppData, preferred: AppData): AppData {
  const sessions = new Map<string, Session>();
  for (const s of other.sessions) sessions.set(s.id, { ...s, solves: [...s.solves] });
  for (const s of preferred.sessions) {
    const existing = sessions.get(s.id);
    sessions.set(s.id, existing ? { ...s, solves: mergeSolves(existing.solves, s.solves) } : s);
  }
  const merged = [...sessions.values()];
  return {
    version: 1,
    currentSessionId: merged.some((s) => s.id === preferred.currentSessionId)
      ? preferred.currentSessionId
      : merged[0]!.id,
    settings: { ...preferred.settings },
    sessions: merged,
    algs: mergeAlgPrefs(other.algs, preferred.algs),
  };
}

function mergeSolves(other: Solve[], preferred: Solve[]): Solve[] {
  const byId = new Map<string, Solve>();
  for (const s of other) byId.set(s.id, s);
  for (const s of preferred) byId.set(s.id, s);
  return [...byId.values()].sort((a, b) => a.date - b.date);
}

/** Número total de solves (para mensajes al usuario). */
export function countSolves(data: AppData): number {
  return data.sessions.reduce((n, s) => n + s.solves.length, 0);
}
