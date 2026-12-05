/**
 * Constructor de algoritmos: partiendo de un caso, el usuario va pulsando
 * movimientos (o los escribe), los ve en un cubo 3D y con ▶ reproduce toda la
 * secuencia desde el caso para comprobar si lo resuelve.
 */
import {
  appendMove,
  builderStart,
  checkSolution,
  ignoredStickers,
  MOVE_PAD,
  parseMoves,
  type Verdict,
} from '../algorithms/builder';
import type { AlgCase } from '../algorithms/cfop';
import { moveCount } from '../algorithms/normalize';
import { validateAlg, type AlgPrefs } from '../algorithms/trainer';
import { applyAlgorithm, applyMove, invertAlgorithm, type CubeState } from '../cube/cube';
import { renderCaseDiagram } from './algDiagram';
import { button, caseTitle, h } from './algWidgets';
import { Cube3D } from './cube3d';

export interface AlgBuilderHost {
  prefs(): AlgPrefs;
  /** El algoritmo es válido y el usuario quiere guardarlo. */
  save(c: AlgCase, alg: string): void;
}

const SPEEDS = [
  { label: 'Lento', ms: 700 },
  { label: 'Normal', ms: 380 },
  { label: 'Rápido', ms: 180 },
];

/** Teclas → movimiento (con Mayúsculas, al revés). */
const KEY_MOVES: Record<string, string> = {
  KeyR: 'R',
  KeyL: 'L',
  KeyU: 'U',
  KeyD: 'D',
  KeyF: 'F',
  KeyB: 'B',
  KeyM: 'M',
  KeyE: 'E',
  KeyS: 'S',
  KeyX: 'x',
  KeyY: 'y',
  KeyZ: 'z',
};

export class AlgBuilder {
  private readonly dialog: HTMLDialogElement;
  private readonly host: AlgBuilderHost;
  private c: AlgCase | null = null;
  private start: CubeState | null = null;
  private cube: Cube3D | null = null;
  private moves: string[] = [];
  /** Cuántos movimientos se ven aplicados en el cubo. */
  private pos = 0;
  private playing = false;
  /** Cambia cada vez que se interrumpe lo que se estaba animando. */
  private gen = 0;
  private chain: Promise<void> = Promise.resolve();
  private speed = SPEEDS[1]!.ms;
  private message: { text: string; error: boolean } | null = null;
  private justPlayed = false;
  /** Se abrió para ver la repetición de un algoritmo (no para crear uno). */
  private replay = false;

  // Partes que se actualizan
  private seqEl!: HTMLElement;
  private inputEl!: HTMLInputElement;
  private verdictEl!: HTMLElement;
  private playBtn!: HTMLButtonElement;
  private progressEl!: HTMLElement;
  private messageEl!: HTMLElement;

  constructor(host: AlgBuilderHost) {
    this.host = host;
    this.dialog = h('dialog', { className: 'alg-builder' });
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.dialog.close();
      else this.onClick(e);
    });
    this.dialog.addEventListener('keydown', (e) => this.onKey(e));
    this.dialog.addEventListener('close', () => {
      this.gen++;
      this.playing = false;
    });
    document.body.append(this.dialog);
  }

  /**
   * Abre el constructor con el caso `c`. Con `replay`, reproduce `initial` al
   * abrir (la repetición en 3D de un algoritmo); si ese algoritmo resuelve el
   * caso visto desde otro lado (otro AUF), el cubo empieza ya en esa vista.
   */
  open(c: AlgCase, initial = '', replay = false): void {
    this.c = c;
    this.replay = replay;
    this.moves = [];
    try {
      this.moves = initial ? parseMoves(initial) : [];
    } catch {
      this.moves = [];
    }
    this.start = builderStart(c);
    if (replay) {
      const verdict = checkSolution(c, this.moves, this.start);
      if (verdict.kind === 'pre-auf') this.start = applyMove(this.start, verdict.auf);
    }
    this.pos = 0;
    this.playing = false;
    this.gen++;
    this.message = null;
    this.justPlayed = false;
    this.cube = new Cube3D(this.start, (s) => ignoredStickers(s, c.set));
    this.build(c);
    if (!this.dialog.open) this.dialog.showModal();
    this.playBtn.focus();
    if (replay && this.moves.length) void this.play();
  }

  // ---------- Dibujo ----------

  private build(c: AlgCase): void {
    const set = c.set;
    const hint =
      set === 'f2l'
        ? 'Objetivo: meter el par en la ranura frontal derecha sin romper la cruz ni las otras ranuras. Lo gris no importa.'
        : set === 'oll'
          ? 'Objetivo: dejar toda la cara de arriba blanca sin romper F2L. Lo gris no importa.'
          : 'Objetivo: resolver el cubo entero (la cara de arriba ya está orientada).';

    this.seqEl = h('div', { className: 'builder-seq' });
    this.inputEl = h('input', {
      className: 'builder-input',
      placeholder: "O escríbelo aquí: R U R' U'…",
      autocomplete: 'off',
      spellcheck: false,
      name: 'builder-alg',
    });
    this.inputEl.addEventListener('change', () => this.fromText());
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.fromText();
      }
    });
    this.verdictEl = h('div', { className: 'builder-verdict' });
    this.progressEl = h('span', { className: 'muted builder-progress' });
    this.messageEl = h('p', { className: 'builder-message' });
    this.playBtn = button('▶ Reproducir', { className: 'primary' }, { action: 'play' });

    const speed = h(
      'select',
      { className: 'builder-speed', title: 'Velocidad' },
      ...SPEEDS.map((s) =>
        h('option', { value: String(s.ms), textContent: s.label, selected: s.ms === this.speed }),
      ),
    );
    speed.addEventListener('change', () => (this.speed = Number(speed.value)));

    const pad = h(
      'div',
      { className: 'builder-pad' },
      ...MOVE_PAD.map((group) =>
        h(
          'div',
          { className: 'pad-group' },
          h('span', { className: 'pad-title muted', textContent: group.title }),
          h(
            'div',
            { className: 'pad-keys' },
            ...group.bases.map((base) =>
              h(
                'div',
                { className: 'pad-col' },
                ...[base, `${base}'`, `${base}2`].map((m) =>
                  button(
                    m,
                    { className: 'pad-key', title: `Añadir ${m}` },
                    { action: 'move', move: m },
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

    this.dialog.replaceChildren(
      h(
        'header',
        { className: 'builder-head' },
        h('div', { className: 'builder-diagram' }, renderCaseDiagram(c.set, c.algs[0]!)),
        h(
          'div',
          {},
          h('h2', {
            textContent: `${this.replay ? 'Repetición en 3D' : 'Crear algoritmo'} · ${caseTitle(c)}`,
          }),
          h('p', { className: 'muted', textContent: hint }),
          h('p', {
            className: 'muted small',
            textContent:
              'Teclado: R L U D F B M E S x y z (con Mayús = al revés) · ⌫ deshacer · Espacio reproducir. Arrastra el cubo para girar la vista.',
          }),
        ),
        button('✕', { className: 'detail-close', title: 'Cerrar (Esc)' }, { action: 'close' }),
      ),
      h(
        'div',
        { className: 'builder-body' },
        h(
          'div',
          { className: 'builder-stage' },
          this.cube!.element,
          h(
            'div',
            { className: 'builder-controls' },
            button('⏮', { title: 'Volver al caso' }, { action: 'reset' }),
            button('◀', { title: 'Paso atrás' }, { action: 'back' }),
            this.playBtn,
            button('▶|', { title: 'Paso adelante' }, { action: 'forward' }),
            button('⏭', { title: 'Ir al final' }, { action: 'end' }),
            speed,
          ),
          this.progressEl,
          this.verdictEl,
        ),
        h(
          'div',
          { className: 'builder-side' },
          h('h3', {}, 'Tu algoritmo'),
          this.seqEl,
          this.inputEl,
          pad,
          h(
            'div',
            { className: 'builder-edit' },
            button('⌫ Deshacer', {}, { action: 'undo' }),
            button('🗑 Limpiar', {}, { action: 'clear' }),
          ),
          h(
            'div',
            { className: 'builder-save' },
            button('💾 Guardar en mis algoritmos', { className: 'primary' }, { action: 'save' }),
          ),
          this.messageEl,
        ),
      ),
    );
    this.update();
  }

  /** Refresca la secuencia, el veredicto y los controles. */
  private update(): void {
    const c = this.c;
    if (!c) return;
    this.seqEl.replaceChildren(
      ...(this.moves.length
        ? this.moves.map((m, i) =>
            button(
              m,
              {
                className: `seq-chip${i < this.pos ? ' done' : ''}${i === this.pos - 1 ? ' current' : ''}`,
                title: 'Ver el cubo tras este movimiento',
              },
              { action: 'jump', index: String(i + 1) },
            ),
          )
        : [h('span', { className: 'muted', textContent: 'Pulsa movimientos para empezar…' })]),
    );
    if (document.activeElement !== this.inputEl) this.inputEl.value = this.moves.join(' ');

    this.playBtn.textContent = this.playing ? '⏸ Pausa' : '▶ Reproducir';
    this.progressEl.textContent = this.moves.length
      ? `Movimiento ${this.pos} de ${this.moves.length} · ${moveCount(this.moves.join(' '))} mov. (HTM)`
      : '';

    const verdict = checkSolution(c, this.moves, this.start!);
    this.verdictEl.replaceChildren(...this.verdictContent(verdict));
    this.verdictEl.className = `builder-verdict v-${verdict.kind}${this.justPlayed ? ' flash' : ''}`;

    this.messageEl.textContent = this.message?.text ?? '';
    this.messageEl.className = `builder-message${this.message?.error ? ' auth-error' : ' detail-ok'}`;
  }

  private verdictContent(v: Verdict): (Node | string)[] {
    switch (v.kind) {
      case 'empty':
        return ['Añade movimientos y pulsa ▶ para ver si resuelve el caso.'];
      case 'solved':
        return ['✔ ¡Funciona! Resuelve el caso.'];
      case 'post-auf':
        return [
          `Casi: al final falta ${v.auf} para alinear la última capa. `,
          button(`Añadir ${v.auf}`, { className: 'link-btn' }, { action: 'append', move: v.auf }),
        ];
      case 'pre-auf':
        return [
          `Funciona si empiezas con ${v.auf} (el caso visto desde otro lado). `,
          button(
            `Empezar con ${v.auf}`,
            { className: 'link-btn' },
            { action: 'prepend', move: v.auf },
          ),
        ];
      case 'wrong':
        return ['✘ Todavía no resuelve el caso.'];
    }
  }

  // ---------- Animación ----------

  private stateAt(i: number): CubeState {
    return applyAlgorithm(this.start!, this.moves.slice(0, i).join(' '));
  }

  /** Muestra al instante el cubo tras `i` movimientos y corta lo que se animaba. */
  private showAt(i: number): void {
    this.gen++;
    this.playing = false;
    this.chain = Promise.resolve();
    this.pos = Math.max(0, Math.min(i, this.moves.length));
    this.cube!.setState(this.stateAt(this.pos));
  }

  /** Encola la animación de `token` (se descarta si algo la interrumpe). */
  private enqueue(token: string): void {
    const gen = this.gen;
    this.chain = this.chain.then(() =>
      gen === this.gen ? this.cube!.animate(token, this.speed) : undefined,
    );
  }

  private async play(): Promise<void> {
    if (this.playing) {
      // Pausa: el cubo se queda en el último movimiento terminado
      this.showAt(this.pos);
      this.update();
      return;
    }
    if (this.moves.length === 0) return;
    if (this.pos >= this.moves.length) this.showAt(0);
    else this.showAt(this.pos);
    this.playing = true;
    this.justPlayed = false;
    this.update();
    const gen = this.gen;
    while (this.pos < this.moves.length) {
      await this.cube!.animate(this.moves[this.pos]!, this.speed);
      if (gen !== this.gen) return;
      this.pos++;
      this.update();
    }
    this.playing = false;
    this.justPlayed = true;
    this.update();
    this.justPlayed = false;
  }

  private step(delta: 1 | -1): void {
    const target = this.pos + delta;
    if (target < 0 || target > this.moves.length) return;
    if (this.playing) this.showAt(this.pos);
    const token = delta === 1 ? this.moves[this.pos]! : invertAlgorithm(this.moves[this.pos - 1]!);
    this.pos = target;
    this.enqueue(token);
  }

  // ---------- Edición ----------

  private add(token: string): void {
    if (this.playing || this.pos !== this.moves.length) this.showAt(this.moves.length);
    this.moves = appendMove(this.moves, token);
    this.pos = this.moves.length;
    this.message = null;
    this.enqueue(token);
  }

  private undo(): void {
    const last = this.moves.at(-1);
    if (last === undefined) return;
    const atEnd = !this.playing && this.pos === this.moves.length;
    this.moves = this.moves.slice(0, -1);
    this.message = null;
    if (atEnd) {
      this.pos = this.moves.length;
      this.enqueue(invertAlgorithm(last));
    } else {
      this.showAt(Math.min(this.pos, this.moves.length));
    }
  }

  private fromText(): void {
    try {
      const moves = parseMoves(this.inputEl.value);
      if (moves.join(' ') === this.moves.join(' ')) return;
      this.moves = moves;
      this.message = null;
      this.showAt(this.moves.length);
    } catch (err) {
      this.message = { text: err instanceof Error ? err.message : String(err), error: true };
    }
    this.update();
  }

  private save(): void {
    const c = this.c;
    if (!c) return;
    const alg = this.moves.join(' ');
    const error = validateAlg(c, alg, this.host.prefs(), { allowRewrite: true });
    if (error) {
      this.message = { text: error, error: true };
      this.update();
      return;
    }
    this.host.save(c, alg);
    this.dialog.close();
  }

  // ---------- Eventos ----------

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!btn) return;
    const { action, move, index } = btn.dataset;
    switch (action) {
      case 'close':
        this.dialog.close();
        return;
      case 'move':
        this.add(move!);
        break;
      case 'append':
        this.add(move!);
        break;
      case 'prepend':
        this.moves = [move!, ...this.moves];
        this.showAt(0);
        void this.play();
        return;
      case 'undo':
        this.undo();
        break;
      case 'clear':
        this.moves = [];
        this.message = null;
        this.showAt(0);
        break;
      case 'play':
        void this.play();
        return;
      case 'reset':
        this.showAt(0);
        break;
      case 'end':
        this.showAt(this.moves.length);
        break;
      case 'back':
        this.step(-1);
        break;
      case 'forward':
        this.step(1);
        break;
      case 'jump':
        this.showAt(Number(index));
        break;
      case 'save':
        this.save();
        return;
      default:
        return;
    }
    this.update();
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target === this.inputEl || e.ctrlKey || e.metaKey || e.altKey) return;
    // Que las teclas no lleguen al timer ni a otros atajos de la página
    e.stopPropagation();
    if (e.code === 'Escape') return;
    let handled = true;
    const move = KEY_MOVES[e.code];
    if (move) this.add(e.shiftKey ? `${move}'` : move);
    else if (e.code === 'Backspace') this.undo();
    else if (e.code === 'Space') {
      void this.play();
      e.preventDefault();
      return;
    } else if (e.code === 'ArrowLeft') this.step(-1);
    else if (e.code === 'ArrowRight') this.step(1);
    else handled = false;
    if (handled) {
      e.preventDefault();
      this.update();
    }
  }
}
