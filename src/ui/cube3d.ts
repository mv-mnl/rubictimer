/**
 * Cubo 3x3 en 3D con transformaciones CSS (sin dependencias). Dibuja un
 * `CubeState` del simulador y anima cada movimiento girando las piezas de la
 * capa. Se puede girar la vista arrastrando.
 */
import {
  applyMove,
  parseMove,
  stickersInMove,
  type CubeState,
  type Face,
  type Vec,
} from '../cube/cube';

const COLORS: Record<Face, string> = {
  U: '#ffffff',
  D: '#ffd500',
  F: '#009b48',
  B: '#0046ad',
  R: '#b71234',
  L: '#ff5800',
};
const IGNORED = '#5a616b';

const SIZE = 54; // lado de una pieza en px

/** Caras de una pieza: normal en coordenadas del simulador y transformación CSS. */
const SIDES: { normal: Vec; transform: string }[] = [
  { normal: [0, 0, 1], transform: '' },
  { normal: [0, 0, -1], transform: 'rotateY(180deg)' },
  { normal: [1, 0, 0], transform: 'rotateY(90deg)' },
  { normal: [-1, 0, 0], transform: 'rotateY(-90deg)' },
  { normal: [0, 1, 0], transform: 'rotateX(90deg)' },
  { normal: [0, -1, 0], transform: 'rotateX(-90deg)' },
];

const AXIS_INFO: Record<Face, { axis: 0 | 1 | 2; sign: 1 | -1 }> = {
  R: { axis: 0, sign: 1 },
  L: { axis: 0, sign: -1 },
  U: { axis: 1, sign: 1 },
  D: { axis: 1, sign: -1 },
  F: { axis: 2, sign: 1 },
  B: { axis: 2, sign: -1 },
};

const key = (v: readonly number[]) => v.join(',');

interface Cubie {
  pos: Vec;
  el: HTMLElement;
  /** Pegatina de cada cara, por normal. */
  stickers: Map<string, HTMLElement>;
}

/** Posición CSS de una pieza (en CSS la y crece hacia abajo). */
const placement = (p: Vec) =>
  `translate3d(${(p[0] * SIZE) / 2}px, ${(-p[1] * SIZE) / 2}px, ${(p[2] * SIZE) / 2}px)`;

export class Cube3D {
  readonly element: HTMLElement;
  private readonly cube: HTMLElement;
  private readonly cubies: Cubie[] = [];
  private state: CubeState;
  private ignored: (state: CubeState) => boolean[];
  private running: Animation[] = [];
  private view = { x: -28, y: -38 };

  constructor(
    state: CubeState,
    ignored: (state: CubeState) => boolean[] = (s) => s.stickers.map(() => false),
  ) {
    this.state = state;
    this.ignored = ignored;
    this.element = document.createElement('div');
    this.element.className = 'cube3d-scene';
    this.element.title = 'Arrastra para girar la vista';
    this.cube = document.createElement('div');
    this.cube.className = 'cube3d';
    this.element.append(this.cube);

    for (const x of [-2, 0, 2]) {
      for (const y of [-2, 0, 2]) {
        for (const z of [-2, 0, 2]) {
          if (x === 0 && y === 0 && z === 0) continue;
          const pos: Vec = [x, y, z];
          const el = document.createElement('div');
          el.className = 'cubie';
          el.style.transform = placement(pos);
          const stickers = new Map<string, HTMLElement>();
          for (const side of SIDES) {
            const face = document.createElement('div');
            face.className = 'cubie-face';
            face.style.transform = `${side.transform} translateZ(${SIZE / 2}px)`;
            const sticker = document.createElement('div');
            sticker.className = 'cubie-sticker';
            face.append(sticker);
            el.append(face);
            stickers.set(key(side.normal), sticker);
          }
          this.cube.append(el);
          this.cubies.push({ pos, el, stickers });
        }
      }
    }
    this.applyView();
    this.enableDrag();
    this.paint();
  }

  get current(): CubeState {
    return this.state;
  }

  /** Muestra un estado al instante (cancela la animación en curso). */
  setState(state: CubeState): void {
    this.cancel();
    this.state = state;
    this.paint();
  }

  resetView(): void {
    this.view = { x: -28, y: -38 };
    this.applyView();
  }

  /**
   * Anima `token` y deja el cubo en el estado resultante. Si otra llamada a
   * `setState` la cancela, se resuelve sin cambiar nada.
   */
  async animate(token: string, durationMs: number): Promise<void> {
    this.cancel();
    const move = parseMove(token);
    const after = applyMove(this.state, move);
    if (durationMs <= 0) {
      this.state = after;
      this.paint();
      return;
    }
    const { axis, sign } = AXIS_INFO[move.face];
    // Horario visto desde la cara = −90° por cuarto alrededor de la normal (mano derecha)
    const quarters = move.turns === 3 ? -1 : move.turns;
    let angle = -90 * sign * quarters;
    if (axis !== 1) angle = -angle; // la y de CSS va al revés
    const fn = (['rotateX', 'rotateY', 'rotateZ'] as const)[axis];

    const inMove = stickersInMove(this.state, move);
    const moving = new Set<string>();
    this.state.stickers.forEach((st, i) => {
      if (inMove[i]) moving.add(key(st.pos));
    });

    const anims = this.cubies
      .filter((c) => moving.has(key(c.pos)))
      .map((c) =>
        c.el.animate(
          [
            { transform: `${fn}(0deg) ${placement(c.pos)}` },
            { transform: `${fn}(${angle}deg) ${placement(c.pos)}` },
          ],
          { duration: durationMs, easing: 'ease-in-out', fill: 'forwards' },
        ),
      );
    this.running = anims;
    try {
      await Promise.all(anims.map((a) => a.finished));
    } catch {
      return; // cancelada
    }
    if (this.running !== anims) return;
    this.state = after;
    this.paint();
    for (const a of anims) a.cancel();
    this.running = [];
  }

  private cancel(): void {
    const anims = this.running;
    this.running = [];
    for (const a of anims) a.cancel();
  }

  private paint(): void {
    const ignored = this.ignored(this.state);
    const colors = new Map<string, string>();
    this.state.stickers.forEach((st, i) => {
      colors.set(`${key(st.pos)}|${key(st.normal)}`, ignored[i] ? IGNORED : COLORS[st.color]);
    });
    for (const cubie of this.cubies) {
      for (const [normal, el] of cubie.stickers) {
        const color = colors.get(`${key(cubie.pos)}|${normal}`);
        el.style.background = color ?? '';
        el.classList.toggle('inner', !color);
      }
    }
  }

  private applyView(): void {
    this.cube.style.transform = `rotateX(${this.view.x}deg) rotateY(${this.view.y}deg)`;
  }

  private enableDrag(): void {
    let last: { x: number; y: number } | null = null;
    this.element.addEventListener('pointerdown', (e) => {
      last = { x: e.clientX, y: e.clientY };
      this.element.setPointerCapture(e.pointerId);
    });
    this.element.addEventListener('pointermove', (e) => {
      if (!last) return;
      this.view.y += (e.clientX - last.x) * 0.5;
      this.view.x = Math.max(-89, Math.min(89, this.view.x - (e.clientY - last.y) * 0.5));
      last = { x: e.clientX, y: e.clientY };
      this.applyView();
    });
    const end = () => (last = null);
    this.element.addEventListener('pointerup', end);
    this.element.addEventListener('pointercancel', end);
    this.element.addEventListener('dblclick', () => this.resetView());
  }
}
