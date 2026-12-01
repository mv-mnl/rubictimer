/**
 * Simulador de cubo NxN por stickers, sin dependencias del DOM.
 *
 * Coordenadas: x hacia R, y hacia U, z hacia F. Para un cubo N, cada pieza tiene
 * coordenadas enteras en {-(N-1), -(N-3), …, N-1} (paso 2), así el centro es 0.
 * Cada sticker guarda la posición de su pieza y la normal de la cara donde está.
 */

export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';
export const FACES: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B'];

export type Vec = [number, number, number];
type Axis = 0 | 1 | 2;

export interface Sticker {
  pos: Vec;
  normal: Vec;
  /** Cara de origen = color del sticker. */
  color: Face;
}

export interface CubeState {
  n: number;
  stickers: Sticker[];
}

/** Eje y sentido de la normal exterior de cada cara. */
const FACE_AXIS: Record<Face, { axis: Axis; sign: 1 | -1 }> = {
  R: { axis: 0, sign: 1 },
  L: { axis: 0, sign: -1 },
  U: { axis: 1, sign: 1 },
  D: { axis: 1, sign: -1 },
  F: { axis: 2, sign: 1 },
  B: { axis: 2, sign: -1 },
};

export function faceOfNormal(normal: Vec): Face {
  for (const face of FACES) {
    const { axis, sign } = FACE_AXIS[face];
    if (normal[axis] === sign) return face;
  }
  throw new Error(`Normal inválida: ${normal.join(',')}`);
}

export function createCube(n: number): CubeState {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Tamaño de cubo inválido: ${n}`);
  const coords = Array.from({ length: n }, (_, i) => 2 * i - (n - 1));
  const max = n - 1;
  const stickers: Sticker[] = [];
  for (const face of FACES) {
    const { axis, sign } = FACE_AXIS[face];
    const [a1, a2] = ([0, 1, 2] as Axis[]).filter((a) => a !== axis) as [Axis, Axis];
    for (const c1 of coords) {
      for (const c2 of coords) {
        const pos: Vec = [0, 0, 0];
        pos[axis] = sign * max;
        pos[a1] = c1;
        pos[a2] = c2;
        const normal: Vec = [0, 0, 0];
        normal[axis] = sign;
        stickers.push({ pos, normal, color: face });
      }
    }
  }
  return { n, stickers };
}

/**
 * Rota un vector 90° alrededor de un eje. `clockwise` es horario mirando
 * desde el lado positivo del eje hacia el centro (= −90° por la regla de la mano derecha).
 */
function rotate(v: Vec, axis: Axis, clockwise: boolean): Vec {
  const [x, y, z] = v;
  const s = clockwise ? 1 : -1;
  if (axis === 0) return [x, s * z, -s * y];
  if (axis === 1) return [-s * z, y, s * x];
  return [s * y, -s * x, z];
}

export interface Move {
  face: Face;
  /** Cuántas capas desde la cara gira (1 = solo la exterior, 2 = Rw en 4x4…). */
  depth: number;
  /** Cuartos de vuelta horarios: 1, 2 o 3 (= '). */
  turns: 1 | 2 | 3;
  /**
   * Primera capa que gira, contando desde la cara (por defecto 1). Los slices
   * (M, E, S) empiezan en la 2; `Infinity` en `depth` = todo el cubo (x, y, z).
   */
  start?: number;
}

const MOVE_RE = /^(\d*)([URFDLB])(w?)(['2]?)$/;
const EXTRA_RE = /^([urfdlbMESxyz])(['2]?)$/;

/** Slices y rotaciones: cara cuyo sentido siguen y capas que giran. */
const EXTRA_MOVES: Record<string, { face: Face; kind: 'wide' | 'slice' | 'rotation' }> = {
  u: { face: 'U', kind: 'wide' },
  r: { face: 'R', kind: 'wide' },
  f: { face: 'F', kind: 'wide' },
  d: { face: 'D', kind: 'wide' },
  l: { face: 'L', kind: 'wide' },
  b: { face: 'B', kind: 'wide' },
  M: { face: 'L', kind: 'slice' },
  E: { face: 'D', kind: 'slice' },
  S: { face: 'F', kind: 'slice' },
  x: { face: 'R', kind: 'rotation' },
  y: { face: 'U', kind: 'rotation' },
  z: { face: 'F', kind: 'rotation' },
};

/**
 * Interpreta un movimiento en notación WCA: `R`, `U'`, `F2`, `Rw`, `3Rw'`…
 * También acepta la notación habitual de algoritmos: `r` (= Rw), slices `M E S`
 * (todas las capas internas) y rotaciones `x y z`.
 */
export function parseMove(token: string): Move {
  const extra = EXTRA_RE.exec(token);
  if (extra) {
    const [, name, suffix] = extra;
    const { face, kind } = EXTRA_MOVES[name!]!;
    const turns = suffix === "'" ? 3 : suffix === '2' ? 2 : 1;
    if (kind === 'wide') return { face, depth: 2, turns };
    if (kind === 'slice') return { face, depth: Infinity, turns, start: 2 };
    return { face, depth: Infinity, turns };
  }
  const m = MOVE_RE.exec(token);
  if (!m) throw new Error(`Movimiento no reconocido: ${token}`);
  const [, layers, face, wide, suffix] = m;
  const depth = wide ? (layers ? Number(layers) : 2) : 1;
  const turns = suffix === "'" ? 3 : suffix === '2' ? 2 : 1;
  return { face: face as Face, depth, turns };
}

/** Predicado: ¿el sticker está en una de las capas que gira el movimiento? */
function layerFilter(n: number, move: Move): (st: Sticker) => boolean {
  const { axis, sign } = FACE_AXIS[move.face];
  const start = move.start ?? 1;
  // Un slice gira todas las capas internas: hasta la penúltima
  const depth = Math.min(move.depth, move.start !== undefined ? n - 1 : n);
  return (st) => {
    // Capa del sticker contando desde la cara (1 = la exterior)
    const layer = (n - 1 - st.pos[axis]! * sign) / 2 + 1;
    return layer >= start && layer <= depth;
  };
}

/** Para cada sticker, si lo mueve `move` (sirve para resaltar la capa en diagramas). */
export function stickersInMove(state: CubeState, move: Move | string): boolean[] {
  const parsed = typeof move === 'string' ? parseMove(move) : move;
  return state.stickers.map(layerFilter(state.n, parsed));
}

export function applyMove(state: CubeState, move: Move | string): CubeState {
  const parsed = typeof move === 'string' ? parseMove(move) : move;
  const { axis, sign } = FACE_AXIS[parsed.face];
  const inMove = layerFilter(state.n, parsed);
  // Horario visto desde la cara = horario respecto al eje si sign > 0, antihorario si sign < 0
  const clockwise = sign > 0;
  const stickers = state.stickers.map((st) => {
    if (!inMove(st)) return st;
    let { pos, normal } = st;
    for (let i = 0; i < parsed.turns; i++) {
      pos = rotate(pos, axis, clockwise);
      normal = rotate(normal, axis, clockwise);
    }
    return { pos, normal, color: st.color };
  });
  return { n: state.n, stickers };
}

/** Movimientos de un algoritmo; ignora paréntesis y corchetes de agrupación. */
export function tokenize(alg: string): string[] {
  return alg
    .replace(/[()[\]]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** Aplica una secuencia separada por espacios. */
export function applyAlgorithm(state: CubeState, alg: string): CubeState {
  return tokenize(alg).reduce((s, token) => applyMove(s, token), state);
}

/** Inversa de un algoritmo: orden al revés y sentido contrario. */
export function invertAlgorithm(alg: string): string {
  return tokenize(alg)
    .reverse()
    .map((m) => (m.endsWith("'") ? m.slice(0, -1) : m.endsWith('2') ? m : `${m}'`))
    .join(' ');
}

/**
 * Colores de cada cara como matriz [fila][columna], vista desde fuera con la
 * orientación de la red desplegada habitual:
 *
 *       U
 *     L F R B
 *       D
 */
export function facelets(state: CubeState): Record<Face, Face[][]> {
  const { n } = state;
  const idx = (c: number) => (c + (n - 1)) / 2; // −(N−1)…N−1 → 0…N−1
  const rev = (c: number) => n - 1 - idx(c);
  // [fila, columna] de un sticker según la cara en la que está
  const layout: Record<Face, (p: Vec) => [number, number]> = {
    U: ([x, , z]) => [idx(z), idx(x)], // arriba de la red = atrás
    D: ([x, , z]) => [rev(z), idx(x)], // arriba de la red = frente
    F: ([x, y]) => [rev(y), idx(x)],
    B: ([x, y]) => [rev(y), rev(x)],
    R: ([, y, z]) => [rev(y), rev(z)],
    L: ([, y, z]) => [rev(y), idx(z)],
  };

  const result = {} as Record<Face, Face[][]>;
  for (const face of FACES) {
    result[face] = Array.from({ length: n }, () => Array<Face>(n).fill(face));
  }
  for (const st of state.stickers) {
    const face = faceOfNormal(st.normal);
    const [row, col] = layout[face](st.pos);
    result[face][row]![col] = st.color;
  }
  return result;
}

export function isSolved(state: CubeState): boolean {
  const f = facelets(state);
  return FACES.every((face) => f[face].every((row) => row.every((c) => c === f[face][0]![0])));
}
