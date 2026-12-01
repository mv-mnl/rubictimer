/**
 * Guía de notación: qué significa cada movimiento y la geometría de la flecha
 * que lo dibuja sobre la vista isométrica (caras U, F y R visibles). Sin DOM.
 */
import { parseMove, type Face, type Vec } from '../cube/cube.ts';

export interface Arrow {
  from: Vec;
  to: Vec;
}

const AXIS: Record<Face, { axis: 0 | 1 | 2; sign: 1 | -1 }> = {
  R: { axis: 0, sign: 1 },
  L: { axis: 0, sign: -1 },
  U: { axis: 1, sign: 1 },
  D: { axis: 1, sign: -1 },
  F: { axis: 2, sign: 1 },
  B: { axis: 2, sign: -1 },
};

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Longitud de media flecha (las pegatinas van de -2 a 2; la cara mide 6). */
const HALF = 2.5;

/**
 * Flechas que indican el sentido de `token` en la vista isométrica. Se dibujan
 * sobre la cara F (giros en los ejes x e y) o la cara U (eje z), en cada capa
 * que se mueve.
 */
export function moveArrows(token: string): Arrow[] {
  const move = parseMove(token);
  const { axis, sign } = AXIS[move.face];
  const isRotation = move.depth === Infinity && move.start === undefined;
  const isSlice = move.start !== undefined;
  const outer = 2 * sign;
  const layers = isRotation ? [-2, 0, 2] : isSlice ? [0] : move.depth === 2 ? [outer, 0] : [outer];

  // Cara en la que se dibuja y dirección a lo largo de la que va la flecha
  const drawOn: 0 | 1 | 2 = axis === 2 ? 1 : 2; // U para el eje z, F para x e y
  const along = ([0, 1, 2] as const).find((i) => i !== axis && i !== drawOn)!;

  // Sentido: horario visto desde la cara = −(n × p) por la regla de la mano derecha
  const normal: Vec = [0, 0, 0];
  normal[axis] = sign;
  const probe: Vec = [0, 0, 0];
  probe[drawOn] = 3;
  const velocity = cross(normal, probe).map((v) => -v) as Vec;
  const dir = Math.sign(velocity[along]) * (move.turns === 3 ? -1 : 1);

  return layers.map((c) => {
    const from: Vec = [0, 0, 0];
    const to: Vec = [0, 0, 0];
    from[axis] = c;
    to[axis] = c;
    from[drawOn] = 3;
    to[drawOn] = 3;
    from[along] = -HALF * dir;
    to[along] = HALF * dir;
    return { from, to };
  });
}

// ---------- Contenido de la guía ----------

export interface NotationItem {
  /** Movimiento que se dibuja (o `null` si es solo texto). */
  move: string | null;
  title: string;
  text: string;
}

export interface NotationSection {
  title: string;
  intro: string;
  items: NotationItem[];
}

export const NOTATION: NotationSection[] = [
  {
    title: 'Caras',
    intro: "¼ de vuelta horario mirando esa cara. ' = al revés · 2 = media vuelta.",
    items: [
      { move: 'R', title: 'R', text: 'Derecha' },
      { move: 'L', title: 'L', text: 'Izquierda' },
      { move: 'U', title: 'U', text: 'Arriba' },
      { move: 'D', title: 'D', text: 'Abajo' },
      { move: 'F', title: 'F', text: 'Frente' },
      { move: 'B', title: 'B', text: 'Atrás' },
      { move: "R'", title: "R'", text: 'Antihorario' },
      { move: 'R2', title: 'R2', text: 'Media vuelta' },
      { move: null, title: "R2'", text: '= R2' },
    ],
  },
  {
    title: 'Dos capas · capa del medio',
    intro: 'r = Rw. M sigue a L, E sigue a D y S sigue a F.',
    items: [
      { move: 'r', title: 'r', text: 'R + medio' },
      { move: 'u', title: 'u', text: 'U + medio' },
      { move: 'f', title: 'f', text: 'F + medio' },
      { move: 'M', title: 'M', text: 'Medio, como L' },
      { move: 'E', title: 'E', text: 'Medio, como D' },
      { move: 'S', title: 'S', text: 'Medio, como F' },
    ],
  },
  {
    title: 'Rotaciones (todo el cubo)',
    intro: '',
    items: [
      { move: 'x', title: 'x', text: 'Como R' },
      { move: 'y', title: 'y', text: 'Como U' },
      { move: 'z', title: 'z', text: 'Como F' },
    ],
  },
  {
    title: 'Más',
    intro: '',
    items: [
      { move: null, title: '( )', text: 'Solo agrupan; no cambian nada.' },
      { move: null, title: 'AUF', text: "U, U' o U2 para alinear la capa de arriba." },
      { move: null, title: 'F2L', text: 'El par va a la ranura delantera derecha.' },
    ],
  },
  {
    title: 'Triggers',
    intro: '',
    items: [
      { move: null, title: "R U R' U'", text: 'Sexy move' },
      { move: null, title: "R' F R F'", text: 'Sledgehammer' },
      { move: null, title: "R U R' U R U2 R'", text: 'Sune (OLL 27)' },
      { move: null, title: "R U2 R' U' R U' R'", text: 'Antisune (OLL 26)' },
    ],
  },
];
