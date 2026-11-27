import { applyAlgorithm, createCube, facelets, type Face } from '../cube/cube';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Esquema de colores WCA: blanco arriba, verde al frente. */
const COLORS: Record<Face, string> = {
  U: '#ffffff',
  D: '#ffd500',
  F: '#009b48',
  B: '#0046ad',
  R: '#b71234',
  L: '#ff5800',
};

/** Posición de cada cara en la red desplegada, en unidades de cara. */
const NET: Record<Face, [number, number]> = {
  U: [1, 0],
  L: [0, 1],
  F: [1, 1],
  R: [2, 1],
  B: [3, 1],
  D: [1, 2],
};

const FACE_SIZE = 60;
const GAP = 4;

/**
 * Dibuja la red del cubo tal como queda tras aplicar el scramble a un cubo resuelto.
 * Si `size` es `undefined` (evento que no es NxN), oculta el contenedor.
 */
export function renderCubePreview(
  container: HTMLElement,
  size: number | undefined,
  scramble: string,
): void {
  if (!size) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  container.hidden = false;

  let faces: Record<Face, Face[][]>;
  try {
    faces = facelets(applyAlgorithm(createCube(size), scramble));
  } catch (err) {
    console.error('No se pudo simular el scramble', err);
    container.hidden = true;
    return;
  }

  const sticker = FACE_SIZE / size;
  const width = 4 * FACE_SIZE + 3 * GAP;
  const height = 3 * FACE_SIZE + 2 * GAP;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `-1 -1 ${width + 2} ${height + 2}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Estado del cubo tras el scramble');

  for (const [face, [fx, fy]] of Object.entries(NET) as [Face, [number, number]][]) {
    const ox = fx * (FACE_SIZE + GAP);
    const oy = fy * (FACE_SIZE + GAP);
    faces[face].forEach((row, r) =>
      row.forEach((color, c) => {
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(ox + c * sticker));
        rect.setAttribute('y', String(oy + r * sticker));
        rect.setAttribute('width', String(sticker));
        rect.setAttribute('height', String(sticker));
        rect.setAttribute('fill', COLORS[color]);
        rect.setAttribute('class', 'sticker');
        svg.append(rect);
      }),
    );
  }

  container.replaceChildren(svg);
}
