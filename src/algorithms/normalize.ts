/**
 * Reescribe un algoritmo de 3x3 usando solo giros de caras (U R F D L B),
 * sin wide, slices ni rotaciones. Sirve para generar scrambles de práctica y
 * para analizar algoritmos que empiezan o terminan con una rotación (`y R U R'`).
 *
 * Idea: cada cara se identifica por su centro. Una rotación no gira nada, solo
 * cambia qué centro está en cada posición; los wide y slices se descomponen en
 * giros de caras + una rotación (p. ej. `r = L x`, `M = R L' x'`).
 */
import { parseMove, tokenize, type Face } from '../cube/cube.ts';

type Turns = 1 | 2 | 3;

/** Ciclos de posiciones de cada rotación (la pieza en `from` pasa a `to`). */
const ROTATION_CYCLES: Record<'x' | 'y' | 'z', Face[]> = {
  x: ['F', 'U', 'B', 'D'],
  y: ['F', 'L', 'B', 'R'],
  z: ['U', 'R', 'D', 'L'],
};

const OPPOSITE: Record<Face, Face> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

/** Rotación de todo el cubo en el sentido de cada cara. */
const ROTATION_OF: Record<Face, { axis: 'x' | 'y' | 'z'; inverse: boolean }> = {
  R: { axis: 'x', inverse: false },
  L: { axis: 'x', inverse: true },
  U: { axis: 'y', inverse: false },
  D: { axis: 'y', inverse: true },
  F: { axis: 'z', inverse: false },
  B: { axis: 'z', inverse: true },
};

function suffix(turns: number): string {
  const t = ((turns % 4) + 4) % 4;
  return t === 1 ? '' : t === 2 ? '2' : t === 3 ? "'" : '';
}

export function toFaceTurns(alg: string): string {
  // Centro que hay en cada posición (al empezar, cada uno en la suya)
  let at: Record<Face, Face> = { U: 'U', R: 'R', F: 'F', D: 'D', L: 'L', B: 'B' };
  const out: { face: Face; turns: number }[] = [];

  const turn = (position: Face, turns: number) => {
    const face = at[position];
    const last = out.at(-1);
    if (last && last.face === face) {
      last.turns = (last.turns + turns) % 4;
      if (last.turns === 0) out.pop();
    } else if (turns % 4 !== 0) {
      out.push({ face, turns: turns % 4 });
    }
  };

  const rotate = (face: Face, turns: number) => {
    const { axis, inverse } = ROTATION_OF[face];
    const cycle = ROTATION_CYCLES[axis];
    const steps = (((inverse ? -turns : turns) % 4) + 4) % 4;
    for (let s = 0; s < steps; s++) {
      const next = { ...at };
      cycle.forEach((from, i) => {
        next[cycle[(i + 1) % 4]!] = at[from];
      });
      at = next;
    }
  };

  for (const token of tokenize(alg)) {
    const move = parseMove(token);
    const turns: Turns = move.turns;
    const isRotation = move.depth === Infinity && move.start === undefined;
    const isSlice = move.start !== undefined;
    if (isRotation) {
      rotate(move.face, turns);
    } else if (isSlice) {
      // M = R L' x'  (M sigue a L): la cara opuesta gira en contra y luego se rota
      turn(OPPOSITE[move.face], turns);
      turn(move.face, -turns);
      rotate(move.face, turns);
    } else if (move.depth === 2) {
      // r = L x: la cara opuesta gira en el mismo sentido y luego se rota
      turn(OPPOSITE[move.face], turns);
      rotate(move.face, turns);
    } else if (move.depth === 1) {
      turn(move.face, turns);
    } else {
      throw new Error(`Movimiento no soportado en 3x3: ${token}`);
    }
  }
  return out.map((m) => `${m.face}${suffix(m.turns)}`).join(' ');
}

/** Movimientos de un algoritmo sin rotaciones (para contar su longitud). */
export function moveCount(alg: string): number {
  return tokenize(toFaceTurns(alg)).length;
}
