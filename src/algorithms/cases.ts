/**
 * Análisis de casos de CFOP (F2L, OLL, PLL) a partir de su algoritmo.
 *
 * El "estado del caso" es lo que queda al aplicar la inversa del algoritmo a un
 * cubo resuelto: justo el estado que ese algoritmo resuelve. Así el diagrama
 * que se muestra se deduce del propio algoritmo y nunca puede contradecirlo.
 *
 * Convención del simulador: U (blanco) arriba, F (verde) al frente. Para las
 * fases de última capa la cara U del simulador hace de última capa.
 */
import {
  applyAlgorithm,
  applyMove,
  createCube,
  faceOfNormal,
  invertAlgorithm,
  type CubeState,
  type Face,
  type Sticker,
  type Vec,
} from '../cube/cube.ts';
import { toFaceTurns } from './normalize.ts';

const TOP = 2; // coordenada de la capa U en un 3x3

/**
 * Estado que resuelve `alg`, con los centros en su sitio. El algoritmo se
 * reescribe antes con giros de caras, así se admiten rotaciones (`y R U R'`).
 */
export function caseState(alg: string): CubeState {
  return applyAlgorithm(createCube(3), invertAlgorithm(toFaceTurns(alg)));
}

const key = (v: Vec) => v.join(',');
const isTop = (st: Sticker) => st.pos[1] === TOP;
const inPlace = (st: Sticker) => st.color === faceOfNormal(st.normal);
const sortedKey = (st: Sticker) => `${key(st.pos)}|${key(st.normal)}`;

function byPosition(stickers: Sticker[]): Sticker[] {
  return [...stickers].sort((a, b) => (sortedKey(a) < sortedKey(b) ? -1 : 1));
}

/** Los centros están en su sitio (el algoritmo no deja el cubo girado). */
export function centersHome(state: CubeState): boolean {
  return state.stickers.filter((st) => st.pos.filter((c) => c === 0).length === 2).every(inPlace);
}

/** Las dos primeras capas (todo menos la capa U) están resueltas. */
export function isF2LSolved(state: CubeState): boolean {
  return state.stickers.filter((st) => !isTop(st)).every(inPlace);
}

/** Posiciones del par de la ranura FR: esquina DFR y arista FR. */
const SLOT_POSITIONS = new Set([key([2, -2, 2]), key([2, 0, 2])]);

/** Cruz y las otras tres ranuras resueltas (la ranura FR y la capa U pueden estar mal). */
export function isRestOfF2LSolved(state: CubeState): boolean {
  return state.stickers
    .filter((st) => !isTop(st) && !SLOT_POSITIONS.has(key(st.pos)))
    .every(inPlace);
}

/** Las 4 orientaciones de la capa U (AUF) del estado. */
function aufVariants(state: CubeState): CubeState[] {
  const out = [state];
  for (let i = 1; i < 4; i++) out.push(applyMove(out[i - 1]!, 'U'));
  return out;
}

/** Firma de la orientación de la última capa, sin importar el AUF. */
export function ollSignature(state: CubeState): string {
  return aufVariants(state)
    .map((s) =>
      byPosition(s.stickers.filter(isTop))
        .map((st) => (st.color === 'U' ? '1' : '0'))
        .join(''),
    )
    .sort()[0]!;
}

/** Ciclo de las caras laterales vistas desde arriba (sentido de U). */
const SIDE_CYCLE: Face[] = ['F', 'L', 'B', 'R'];

/** Firma de la permutación de la última capa, sin importar AUF antes ni después. */
export function pllSignature(state: CubeState): string {
  const signatures: string[] = [];
  for (const s of aufVariants(state)) {
    const sides = byPosition(s.stickers.filter((st) => isTop(st) && st.normal[1] === 0));
    for (let shift = 0; shift < 4; shift++) {
      // Reetiquetar colores = AUF después del algoritmo
      const relabel = (c: Face) => {
        const i = SIDE_CYCLE.indexOf(c);
        return i < 0 ? c : SIDE_CYCLE[(i + shift) % 4]!;
      };
      signatures.push(sides.map((st) => relabel(st.color)).join(''));
    }
  }
  return signatures.sort()[0]!;
}

/** Stickers del par de la ranura FR (esquina D-F-R y arista F-R) estén donde estén. */
function slotPairStickers(state: CubeState): Sticker[] {
  const byPos = new Map<string, Sticker[]>();
  for (const st of state.stickers) {
    const k = key(st.pos);
    byPos.set(k, [...(byPos.get(k) ?? []), st]);
  }
  const wanted = ['DFR', 'FR'];
  return [...byPos.values()]
    .filter((piece) =>
      wanted.includes(
        piece
          .map((st) => st.color)
          .sort((a, b) => 'DFR'.indexOf(a) - 'DFR'.indexOf(b))
          .join(''),
      ),
    )
    .flat();
}

/** Firma de la posición del par de F2L, sin importar el AUF. */
export function f2lSignature(state: CubeState): string {
  return aufVariants(state)
    .map((s) =>
      [...slotPairStickers(s)]
        .sort((a, b) => (a.color < b.color ? -1 : a.color > b.color ? 1 : 0))
        .map((st) => `${st.color}@${key(st.pos)}/${key(st.normal)}`)
        .join(' '),
    )
    .sort()[0]!;
}

export type F2LGroup = 'both-top' | 'corner-top' | 'edge-top' | 'both-slot';

/** Grupo del caso de F2L según dónde están la esquina y la arista del par. */
export function f2lGroup(state: CubeState): F2LGroup {
  const pair = slotPairStickers(state);
  const corner = pair.find((st) => st.color === 'D')!;
  const edge = pair.find((st) => st.color === 'F' && st.pos.filter((c) => c === 0).length === 1)!;
  const cornerTop = corner.pos[1] === TOP;
  const edgeTop = edge.pos[1] === TOP;
  if (cornerTop && edgeTop) return 'both-top';
  if (cornerTop) return 'corner-top';
  if (edgeTop) return 'edge-top';
  return 'both-slot';
}

export interface PieceMove {
  /** Columna y fila (0–2) en la vista superior de la capa U. */
  from: [number, number];
  to: [number, number];
}

/** Vista superior: x → columna, z → fila (fila 0 = atrás). */
const topCell = (pos: Vec): [number, number] => [(pos[0] + 2) / 2, (pos[2] + 2) / 2];

/**
 * Hacia dónde mueve el algoritmo cada pieza de la capa U (para dibujar las
 * flechas de PLL). Omite las piezas que no se mueven.
 */
export function topLayerMoves(alg: string): PieceMove[] {
  const start = caseState(alg);
  const end = applyAlgorithm(start, toFaceTurns(alg));
  const moves: PieceMove[] = [];
  start.stickers.forEach((st, i) => {
    // Un sticker por pieza: el que mira hacia arriba (PLL no cambia la orientación)
    if (!isTop(st) || st.normal[1] !== 1 || (st.pos[0] === 0 && st.pos[2] === 0)) return;
    const after = end.stickers[i]!;
    if (key(after.pos) === key(st.pos)) return;
    moves.push({ from: topCell(st.pos), to: topCell(after.pos) });
  });
  return moves;
}
