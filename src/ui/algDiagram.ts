import type { AlgSet } from '../algorithms/cfop';
import { caseState, topLayerMoves, type PieceMove } from '../algorithms/cases';
import { moveArrows } from '../algorithms/notation';
import {
  applyMove,
  createCube,
  stickersInMove,
  type CubeState,
  type Face,
  type Sticker,
  type Vec,
} from '../cube/cube';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Colores para las fases de CFOP: la última capa (cara U del simulador) se
 * muestra amarilla y la cruz blanca abajo, como se resuelve en la práctica.
 * Con amarillo arriba y verde al frente, la derecha es naranja.
 */
const COLORS: Record<Face, string> = {
  U: '#ffd500',
  D: '#ffffff',
  F: '#009b48',
  B: '#0046ad',
  R: '#ff5800',
  L: '#b71234',
};
const GRAY = '#4a525d';

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function svgRoot(viewBox: string, label: string): SVGSVGElement {
  const svg = el('svg', { viewBox, role: 'img', 'aria-label': label });
  svg.classList.add('alg-svg');
  return svg;
}

// ---------- Vista superior (OLL / PLL) ----------

const CELL = 30;
const STRIP = 9;
const GAP = 3;
const OFFSET = STRIP + GAP; // inicio de la cuadrícula 3x3
const SIZE = OFFSET * 2 + CELL * 3;

/** Rectángulo de un sticker de la capa U en la vista superior. */
function topRect(st: Sticker): [number, number, number, number] | null {
  const [x, , z] = st.pos;
  const col = (x + 2) / 2;
  const row = (z + 2) / 2;
  const [nx, ny, nz] = st.normal;
  const at = (i: number) => OFFSET + i * CELL;
  if (ny === 1) return [at(col), at(row), CELL, CELL];
  if (nz === 1) return [at(col), SIZE - STRIP, CELL, STRIP];
  if (nz === -1) return [at(col), 0, CELL, STRIP];
  if (nx === 1) return [SIZE - STRIP, at(row), STRIP, CELL];
  if (nx === -1) return [0, at(row), STRIP, CELL];
  return null;
}

let markerSeq = 0;

function drawArrows(svg: SVGSVGElement, moves: PieceMove[]): void {
  const id = `alg-arrow-${++markerSeq}`;
  const defs = el('defs', {});
  const marker = el('marker', {
    id,
    viewBox: '0 0 10 10',
    refX: 8,
    refY: 5,
    markerWidth: 4.5,
    markerHeight: 4.5,
    orient: 'auto-start-reverse',
  });
  marker.append(el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'alg-arrow-head' }));
  defs.append(marker);
  svg.append(defs);

  const center = ([c, r]: [number, number]) => [
    OFFSET + c * CELL + CELL / 2,
    OFFSET + r * CELL + CELL / 2,
  ];
  const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];
  const done = new Set<PieceMove>();
  for (const move of moves) {
    if (done.has(move)) continue;
    // Intercambio de dos piezas: una sola flecha con dos puntas
    const back = moves.find((m) => same(m.from, move.to) && same(m.to, move.from));
    if (back) done.add(back);
    const [x1, y1] = center(move.from);
    const [x2, y2] = center(move.to);
    const len = Math.hypot(x2! - x1!, y2! - y1!);
    const trim = 7 / len;
    const line = el('line', {
      x1: x1! + (x2! - x1!) * (back ? trim : trim * 0.6),
      y1: y1! + (y2! - y1!) * (back ? trim : trim * 0.6),
      x2: x2! - (x2! - x1!) * trim,
      y2: y2! - (y2! - y1!) * trim,
      class: 'alg-arrow',
      'marker-end': `url(#${id})`,
    });
    if (back) line.setAttribute('marker-start', `url(#${id})`);
    svg.append(line);
  }
}

function topView(
  state: CubeState,
  set: 'oll' | 'pll',
  alg: string,
  arrows: boolean,
): SVGSVGElement {
  const svg = svgRoot(`-1 -1 ${SIZE + 2} ${SIZE + 2}`, `Caso ${set.toUpperCase()}`);
  for (const st of state.stickers) {
    if (st.pos[1] !== 2) continue;
    const rect = topRect(st);
    if (!rect) continue;
    const [x, y, w, h] = rect;
    const fill = set === 'oll' ? (st.color === 'U' ? COLORS.U : GRAY) : COLORS[st.color];
    svg.append(el('rect', { x, y, width: w, height: h, rx: 2, fill, class: 'alg-sticker' }));
  }
  if (set === 'pll' && arrows) drawArrows(svg, topLayerMoves(alg));
  return svg;
}

// ---------- Vista isométrica (F2L) ----------

const COS30 = Math.cos(Math.PI / 6);
const project = ([x, y, z]: Vec): [number, number] => [(x - z) * COS30, (x + z) * 0.5 - y];

/** Vista isométrica genérica: `fill` decide el color de cada sticker visible. */
function isometric(
  state: CubeState,
  label: string,
  fill: (st: Sticker, index: number) => string,
): SVGSVGElement {
  const svg = svgRoot('-5.6 -6.4 11.2 12.8', label);
  state.stickers.forEach((st, index) => {
    const axis = st.normal.findIndex((c) => c === 1);
    if (axis < 0) return; // solo caras visibles: R (x+), U (y+), F (z+)
    const center: Vec = [
      st.pos[0] + st.normal[0],
      st.pos[1] + st.normal[1],
      st.pos[2] + st.normal[2],
    ];
    const [a, b] = [0, 1, 2].filter((i) => i !== axis) as [number, number];
    const corner = (da: number, db: number): Vec => {
      const p: Vec = [...center];
      p[a] = p[a]! + da * 0.92;
      p[b] = p[b]! + db * 0.92;
      return p;
    };
    const points = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
      .map((p) =>
        project(p)
          .map((v) => v.toFixed(3))
          .join(','),
      )
      .join(' ');
    svg.append(el('polygon', { points, fill: fill(st, index), class: 'alg-sticker' }));
  });
  return svg;
}

function isometricView(state: CubeState): SVGSVGElement {
  // Las piezas de la última capa (las que tienen color U) van en gris
  const llPieces = new Set(
    state.stickers.filter((st) => st.color === 'U').map((st) => st.pos.join(',')),
  );
  return isometric(state, 'Caso F2L', (st) =>
    llPieces.has(st.pos.join(',')) ? GRAY : COLORS[st.color],
  );
}

const DIM = '#2b3139';

/**
 * Diagrama de un movimiento para la guía de notación: la capa que gira en
 * color, el resto apagado, y flechas con el sentido del giro.
 */
export function renderMoveDiagram(token: string): SVGSVGElement {
  const cube = createCube(3);
  const moving = stickersInMove(cube, token);
  const svg = isometric(cube, `Movimiento ${token}`, (st, i) =>
    moving[i] ? COLORS[st.color] : DIM,
  );
  const id = `move-arrow-${++markerSeq}`;
  const defs = el('defs', {});
  const marker = el('marker', {
    id,
    viewBox: '0 0 10 10',
    refX: 5,
    refY: 5,
    markerWidth: 2.6,
    markerHeight: 2.6,
    orient: 'auto',
  });
  marker.append(el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'move-arrow-head' }));
  defs.append(marker);
  svg.append(defs);
  for (const { from, to } of moveArrows(token)) {
    const [x1, y1] = project(from);
    const [x2, y2] = project(to);
    const coords = { x1: x1.toFixed(3), y1: y1.toFixed(3), x2: x2.toFixed(3), y2: y2.toFixed(3) };
    // Halo claro debajo para que la flecha se vea sobre cualquier color
    svg.append(el('line', { ...coords, class: 'move-arrow-halo' }));
    svg.append(el('line', { ...coords, class: 'move-arrow', 'marker-end': `url(#${id})` }));
  }
  if (token.endsWith('2')) {
    const t = el('text', { x: 3.2, y: -4.4, class: 'move-double' });
    t.textContent = '×2';
    svg.append(t);
  }
  return svg;
}

export interface CaseDiagramOptions {
  /** Cuartos de vuelta de U aplicados al caso (vista girada, p. ej. para reconocimiento). */
  auf?: number;
  /** Flechas de PLL (se ocultan en el modo reconocimiento: darían la respuesta). */
  arrows?: boolean;
}

/** Diagrama del caso que resuelve `alg`. */
export function renderCaseDiagram(
  set: AlgSet,
  alg: string,
  { auf = 0, arrows = true }: CaseDiagramOptions = {},
): SVGSVGElement {
  let state = caseState(alg);
  for (let i = 0; i < ((auf % 4) + 4) % 4; i++) state = applyMove(state, 'U');
  return set === 'f2l' ? isometricView(state) : topView(state, set, alg, arrows && auf % 4 === 0);
}
