/**
 * Lógica del constructor de algoritmos: ir añadiendo movimientos uno a uno y
 * comprobar con el simulador si la secuencia resuelve el caso. Sin DOM.
 */
import {
  applyAlgorithm,
  applyMove,
  faceOfNormal,
  parseMove,
  tokenize,
  type CubeState,
} from '../cube/cube.ts';
import { caseState, isF2LSolved } from './cases.ts';
import type { AlgCase, AlgSet } from './cfop.ts';
import { toFaceTurns } from './normalize.ts';

/** Botones del teclado de movimientos, por grupos. */
export const MOVE_PAD: readonly { title: string; bases: readonly string[] }[] = [
  { title: 'Caras', bases: ['R', 'L', 'U', 'D', 'F', 'B'] },
  { title: 'Dos capas', bases: ['r', 'l', 'u', 'd', 'f', 'b'] },
  { title: 'Medio', bases: ['M', 'E', 'S'] },
  { title: 'Rotaciones', bases: ['x', 'y', 'z'] },
];

const AUFS = ['', 'U', "U'", 'U2'] as const;

const splitToken = (token: string) => {
  const m = /^(.*?)(['2]?)$/.exec(token)!;
  return { base: m[1]!, turns: m[2] === "'" ? 3 : m[2] === '2' ? 2 : 1 };
};

const withTurns = (base: string, turns: number): string | null => {
  const t = ((turns % 4) + 4) % 4;
  return t === 0 ? null : `${base}${t === 1 ? '' : t === 2 ? '2' : "'"}`;
};

/**
 * Añade `token` al final de la secuencia. Si el último movimiento es del mismo
 * tipo, se combinan: `R` + `R` = `R2`, `R` + `R'` = nada.
 */
export function appendMove(moves: readonly string[], token: string): string[] {
  parseMove(token); // lanza si no es un movimiento válido
  const out = [...moves];
  const last = out.at(-1);
  const next = splitToken(token);
  if (last !== undefined) {
    const prev = splitToken(last);
    if (prev.base === next.base) {
      out.pop();
      const merged = withTurns(prev.base, prev.turns + next.turns);
      if (merged) out.push(merged);
      return out;
    }
  }
  out.push(token);
  return out;
}

/** Movimientos de un texto; lanza un error legible si alguno no es válido. */
export function parseMoves(text: string): string[] {
  const tokens = tokenize(text.replace(/[’‘´`]/g, "'").replace(/2'/g, '2'));
  for (const t of tokens) parseMove(t);
  return tokens;
}

/** Estado desde el que se construye: el caso con la vista del algoritmo principal. */
export function builderStart(c: AlgCase): CubeState {
  return caseState(c.algs[0]!);
}

const topFacesUp = (s: CubeState) =>
  s.stickers.filter((st) => st.normal[1] === 1).every((st) => st.color === 'U');

const solvedFor = (set: AlgSet, s: CubeState): boolean => {
  if (!isF2LSolved(s)) return false;
  if (set === 'f2l') return true;
  if (set === 'oll') return topFacesUp(s);
  return s.stickers.every((st) => st.color === faceOfNormal(st.normal));
};

export type Verdict =
  | { kind: 'empty' }
  | { kind: 'solved' }
  /** Resuelve el caso si se añade este AUF al final (solo OLL/PLL). */
  | { kind: 'post-auf'; auf: string }
  /** Resuelve el caso empezando con este AUF (el caso visto desde otro lado). */
  | { kind: 'pre-auf'; auf: string }
  | { kind: 'wrong' };

/**
 * ¿Resuelve `moves` el caso partiendo de `builderStart(c)`? Se admiten
 * rotaciones y slices: se comparan los colores respecto a los centros.
 */
export function checkSolution(
  c: AlgCase,
  moves: readonly string[],
  start: CubeState = builderStart(c),
): Verdict {
  if (moves.length === 0) return { kind: 'empty' };
  const alg = toFaceTurns(moves.join(' '));
  const end = applyAlgorithm(start, alg);
  if (solvedFor(c.set, end)) return { kind: 'solved' };
  if (c.set !== 'f2l') {
    for (const auf of AUFS.slice(1)) {
      if (solvedFor(c.set, applyMove(end, auf))) return { kind: 'post-auf', auf };
    }
  }
  for (const pre of AUFS.slice(1)) {
    const from = applyMove(start, pre);
    const finals = c.set === 'f2l' ? [''] : AUFS;
    for (const post of finals) {
      const s = applyAlgorithm(from, `${alg} ${post}`);
      if (solvedFor(c.set, s)) return { kind: 'pre-auf', auf: pre };
    }
  }
  return { kind: 'wrong' };
}

/**
 * Pegatinas que no importan para el caso (se pintan en gris): en F2L, todas las
 * de las piezas de la última capa salvo el centro; en OLL, las laterales de esas
 * piezas. Una pieza es de la última capa si tiene una pegatina del color U.
 */
export function ignoredStickers(state: CubeState, set: AlgSet): boolean[] {
  if (set === 'pll') return state.stickers.map(() => false);
  const key = (p: readonly number[]) => p.join(',');
  const lastLayer = new Set(
    state.stickers.filter((st) => st.color === 'U').map((st) => key(st.pos)),
  );
  return state.stickers.map((st) => {
    if (!lastLayer.has(key(st.pos))) return false;
    const isCenter = st.pos.filter((v) => v === 0).length === 2;
    if (isCenter) return false;
    return set === 'f2l' || st.color !== 'U';
  });
}
