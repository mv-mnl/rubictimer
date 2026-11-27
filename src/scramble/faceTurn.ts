/** Generador de números aleatorios en [0, 1). Inyectable para tests. */
export type Rng = () => number;

export interface MoveDef {
  /** Nombre del movimiento base, p. ej. `R` o `Rw`. */
  name: string;
  /** Eje al que pertenece; movimientos del mismo eje conmutan entre sí. */
  axis: number;
}

export const DEFAULT_SUFFIXES = ['', "'", '2'];

export function pick<T>(items: readonly T[], rng: Rng): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error('pick() sobre una lista vacía');
  return item;
}

/**
 * Scramble aleatorio de giros de capa sin redundancias:
 * dentro de una secuencia de movimientos consecutivos del mismo eje, cada capa aparece
 * como máximo una vez. Así se evitan `R R'` (misma cara) y `R L R` (mismo eje).
 */
export function faceTurnScramble(
  moves: readonly MoveDef[],
  length: number,
  rng: Rng,
  suffixes: readonly string[] = DEFAULT_SUFFIXES,
): string[] {
  const result: string[] = [];
  let currentAxis = -1;
  let usedInAxis = new Set<string>();

  while (result.length < length) {
    const move = pick(moves, rng);
    if (move.axis === currentAxis) {
      if (usedInAxis.has(move.name)) continue;
      usedInAxis.add(move.name);
    } else {
      currentAxis = move.axis;
      usedInAxis = new Set([move.name]);
    }
    result.push(move.name + pick(suffixes, rng));
  }
  return result;
}
