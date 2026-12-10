import { ALG_CASES, type AlgCase, type AlgSet } from '../algorithms/cfop';
import {
  caseAlgs,
  caseStats,
  cleanAlg,
  dueCases,
  favoriteAlg,
  KNOWLEDGE_LABEL,
  KNOWLEDGE_LEVELS,
  knowledgeOf,
  knowledgeSummary,
  LEARNING_PATHS,
  pickNextCase,
  practiceWeight,
  recognitionChoices,
  recognitionRate,
  recordRecognition,
  reviewLabel,
  suggestedKnowledge,
  recordTime,
  setKnowledge,
  setupScramble,
  validateAlg,
  type AlgPrefs,
  type Knowledge,
  type KnowledgeFilter,
} from '../algorithms/trainer';
import { formatMs, formatStat } from '../format';
import { Timer } from '../timer/timer';
import { NOTATION } from '../algorithms/notation';
import { renderCaseDiagram, renderMoveDiagram } from './algDiagram';
import { button, caseTitle, diagram, h, ratingButtons, replayButton } from './algWidgets';
import { CaseDetail } from './caseDetail';
import type { CommunityClient } from '../sync/community';
import { HOLD_HINT, renderTimer, timerView } from './display';

const SETS: { id: AlgSet; label: string; intro: string }[] = [
  {
    id: 'f2l',
    label: 'F2L',
    intro:
      'Los 41 casos de F2L para la ranura frontal derecha. Arriba en gris la última capa; la esquina y la arista del par se ven en color.',
  },
  {
    id: 'oll',
    label: 'OLL',
    intro:
      'Los 57 casos de orientación de la última capa (en amarillo, lo que ya mira hacia arriba).',
  },
  {
    id: 'pll',
    label: 'PLL',
    intro:
      'Los 21 casos de permutación de la última capa. Las flechas indican hacia dónde va cada pieza.',
  },
];

const ALL_CASES = new Map<string, AlgCase>(
  Object.values(ALG_CASES)
    .flat()
    .map((c) => [c.id, c]),
);

/** Algoritmos visibles por tarjeta antes de "ver más". */
const VISIBLE_ALGS = 3;

/** Lo que la vista necesita de la app. */
export interface AlgorithmsHost {
  prefs(): AlgPrefs;
  /** Guardar (y sincronizar) tras un cambio en las preferencias. */
  save(): void;
  holdMs(): number;
  /** Algoritmos compartidos por la comunidad. */
  community: CommunityClient;
  username(): string | null;
  /** Abrir el inicio de sesión. */
  requestLogin(): void;
}

// ---------- Utilidades ----------

function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// ---------- Vista ----------

export class AlgorithmsView {
  private set: AlgSet = 'oll';
  private query = '';
  private onlySelected = false;
  /** Filtro por puntuación (`null` = todos). */
  private levelFilter: KnowledgeFilter | null = null;
  private readonly progress: HTMLElement;
  /** Tarjetas con todos los algoritmos desplegados. */
  private expanded = new Set<string>();
  /** Tarjeta con el formulario de "añadir algoritmo" abierto. */
  private adding: string | null = null;
  private addError = '';
  private addDraft = '';

  private readonly host: AlgorithmsHost;
  private readonly detail: CaseDetail;
  /** Algoritmos de la comunidad por caso (para el contador de las tarjetas). */
  private communityCounts: Record<string, number> = {};
  private readonly root: HTMLElement;
  private readonly browse: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly onlySelectedBox: HTMLInputElement;
  private readonly practiceBtn: HTMLButtonElement;
  private readonly intro: HTMLElement;
  private readonly filters: HTMLElement;
  private readonly list: HTMLElement;

  // Práctica
  private readonly practice: HTMLElement;
  private readonly timer: Timer;
  private practicing = false;
  private currentCase: AlgCase | null = null;
  private currentSetup = '';
  private revealed = false;
  private lastResult: { c: AlgCase; ms: number } | null = null;
  /** Práctica del "Repaso de hoy": los casos salen de los repasos pendientes. */
  private reviewMode = false;

  // Reconocimiento
  private readonly recognize: HTMLElement;
  private recognizing = false;
  private recogPool: AlgCase[] = [];
  private recogCase: AlgCase | null = null;
  private recogOptions: AlgCase[] = [];
  private recogShownAt = 0;
  private recogAnswer: { picked: AlgCase; ms: number } | null = null;
  private recogScore = { right: 0, total: 0, ms: 0 };
  private recogTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(root: HTMLElement, host: AlgorithmsHost) {
    this.root = root;
    this.detail = new CaseDetail({
      prefs: () => host.prefs(),
      save: () => host.save(),
      community: host.community,
      username: () => host.username(),
      requestLogin: () => host.requestLogin(),
      changed: () => {
        if (!this.practicing && !this.recognizing) this.renderList();
        void this.loadCommunityCounts();
      },
    });
    this.host = host;
    this.timer = new Timer({ holdMs: host.holdMs() });
    root.classList.add('algorithms');
    // Botones ▶ 3D de la lista, la práctica y el reconocimiento: repetición en el cubo 3D.
    // En captura, para que no los atiendan antes otros clics (abrir ficha, etc.)
    root.addEventListener(
      'click',
      (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-replay]');
        if (!btn) return;
        const c = ALL_CASES.get(btn.dataset.replay!);
        if (!c) return;
        e.stopPropagation();
        btn.blur();
        this.detail.replay(c, btn.dataset.alg ?? '');
      },
      true,
    );

    // --- Cabecera ---
    this.tabs = h('div', { className: 'alg-tabs' });
    this.tabs.setAttribute('role', 'tablist');
    for (const s of SETS) {
      const btn = button(`${s.label} (${ALG_CASES[s.id].length})`, {}, { set: s.id });
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', () => {
        this.set = s.id;
        this.render();
      });
      this.tabs.append(btn);
    }
    this.search = h('input', {
      type: 'search',
      placeholder: 'Buscar: número, nombre, grupo o movimientos…',
      className: 'alg-search',
    });
    this.search.addEventListener('input', () => {
      this.query = this.search.value;
      this.renderList();
    });
    this.onlySelectedBox = h('input', { type: 'checkbox' });
    this.onlySelectedBox.addEventListener('change', () => {
      this.onlySelected = this.onlySelectedBox.checked;
      this.renderList();
    });
    this.practiceBtn = button('Practicar', { className: 'primary practice-start' });
    this.practiceBtn.addEventListener('click', () => this.startPractice());

    const recogBtn = button('Reconocer', {
      title: 'Ves el caso y eliges su nombre (los marcados para practicar, o todos)',
    });
    recogBtn.addEventListener('click', () => this.startRecognition());
    const printBtn = button('Imprimir', {
      title: 'Hoja con los casos visibles y tu algoritmo favorito de cada uno',
    });
    printBtn.addEventListener('click', () => {
      printBtn.blur();
      window.print();
    });
    this.filters = h(
      'div',
      { className: 'alg-head-filters' },
      this.search,
      h('label', { className: 'alg-filter' }, this.onlySelectedBox, 'Solo a practicar'),
      this.practiceBtn,
      recogBtn,
      printBtn,
    );
    const head = h('div', { className: 'alg-head' }, this.tabs, this.filters);
    this.intro = h('p', { className: 'alg-intro' });
    this.list = h('div', { className: 'alg-groups' });
    this.list.addEventListener('click', (e) => this.onListClick(e));
    this.list.addEventListener('change', (e) => this.onListChange(e));
    this.list.addEventListener('submit', (e) => this.onAddSubmit(e));
    this.list.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.name === 'new-alg') this.addDraft = input.value;
    });
    this.progress = h('div', { className: 'alg-progress' });
    this.progress.addEventListener('click', (e) => this.onProgressClick(e));
    this.browse = h('div', { className: 'alg-browse' }, head, this.intro, this.progress, this.list);

    this.practice = h('div', { className: 'alg-practice' });
    this.practice.hidden = true;
    this.practice.addEventListener('click', (e) => this.onPracticeClick(e));
    this.recognize = h('div', { className: 'alg-recognize' });
    this.recognize.hidden = true;
    this.recognize.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (!btn) return;
      btn.blur();
      if (btn.dataset.action === 'exit') this.stopRecognition();
      else if (btn.dataset.action === 'answer') this.answer(Number(btn.dataset.index));
    });
    document.addEventListener('keydown', (e) => {
      if (!this.recognizing || e.repeat) return;
      if (e.code === 'Escape') return this.stopRecognition();
      const index = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (index >= 0) {
        e.preventDefault();
        this.answer(index);
      }
    });
    document.addEventListener('keydown', (e) => {
      // Si la tecla detuvo el timer (main la marca con preventDefault), no puntuar con ella
      if (!this.practicing || e.defaultPrevented || e.repeat || !this.lastResult) return;
      if (['holding', 'ready', 'running', 'inspecting'].includes(this.timer.state)) return;
      const level = { Digit1: 'good', Digit2: 'medium', Digit3: 'bad' }[e.code] as
        Knowledge | undefined;
      if (!level) return;
      e.preventDefault();
      this.rate(this.lastResult.c.id, level);
      this.afterPracticeRating();
    });
    root.append(
      h('div', { className: 'alg-main' }, this.browse, this.practice, this.recognize),
      notationPanel(),
    );
    // Al final: necesita `this.host` y el resto de la vista ya creados
    void this.loadCommunityCounts();
  }

  get isPracticing(): boolean {
    return this.practicing;
  }

  // ---------- Exploración ----------

  render(): void {
    for (const btn of this.tabs.querySelectorAll<HTMLButtonElement>('button')) {
      const on = btn.dataset.set === this.set;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    }
    this.intro.textContent = SETS.find((s) => s.id === this.set)!.intro;
    this.renderList();
  }

  private selectedInSet(): string[] {
    const ids = new Set(ALG_CASES[this.set].map((c) => c.id));
    return this.host.prefs().selected.filter((id) => ids.has(id));
  }

  private matches(c: AlgCase): boolean {
    const prefs = this.host.prefs();
    if (this.onlySelected && !prefs.selected.includes(c.id)) return false;
    if (this.levelFilter && knowledgeOf(prefs, c.id) !== this.levelFilter) return false;
    if (!this.query.trim()) return true;
    const q = normalize(this.query.trim());
    const texts = [`${c.set} ${c.name}`, c.name, c.group, ...caseAlgs(c, prefs).map((a) => a.alg)];
    return texts.some((t) => normalize(t).includes(q));
  }

  private renderList(): void {
    const prefs = this.host.prefs();
    this.renderProgress();
    const selectedCount = this.selectedInSet().length;
    this.practiceBtn.textContent = `Practicar ${this.set.toUpperCase()} · ${selectedCount}`;
    this.practiceBtn.disabled = selectedCount === 0;
    this.practiceBtn.title =
      selectedCount === 0 ? 'Marca los casos que quieres practicar con la casilla de cada uno' : '';

    const groups = new Map<string, AlgCase[]>();
    for (const c of ALG_CASES[this.set]) {
      if (this.matches(c)) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
    }

    const sections = [...groups].map(([name, items]) => {
      const allSelected = items.every((c) => prefs.selected.includes(c.id));
      const toggle = button(
        allSelected ? 'Quitar de práctica' : 'Practicar grupo',
        {
          className: 'link-btn',
        },
        { action: 'select-group', group: name },
      );
      const title = h(
        'h3',
        {},
        `${name} `,
        h('small', { textContent: String(items.length) }),
        toggle,
      );
      const grid = h('div', { className: 'alg-grid' }, ...items.map((c) => this.card(c)));
      return h('section', { className: 'alg-group' }, title, grid);
    });
    if (sections.length === 0) {
      sections.push(
        h('p', {
          className: 'alg-empty',
          textContent: this.levelFilter
            ? 'No hay casos con esa puntuación.'
            : this.onlySelected
              ? 'No hay casos marcados para practicar en este grupo.'
              : 'Ningún caso coincide con la búsqueda.',
        }),
      );
    }
    this.list.replaceChildren(...sections);

    // Recuperar el foco del formulario de "añadir" tras re-renderizar
    const input = this.list.querySelector<HTMLInputElement>('input[name="new-alg"]');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  private card(c: AlgCase): HTMLElement {
    const prefs = this.host.prefs();
    const selected = prefs.selected.includes(c.id);
    const fav = favoriteAlg(c, prefs);
    // El favorito primero, luego el resto en su orden
    const algs = caseAlgs(c, prefs).sort((a, b) => Number(b.alg === fav) - Number(a.alg === fav));
    const expanded = this.expanded.has(c.id);
    const visible = expanded ? algs : algs.slice(0, VISIBLE_ALGS);

    const check = h('input', { type: 'checkbox', checked: selected, title: 'Practicar este caso' });
    check.dataset.action = 'select';
    check.dataset.case = c.id;

    const stats = caseStats(prefs, c.id);
    const statsLine = stats.count
      ? h('span', {
          className: 'alg-stats',
          textContent: `⌀ ${formatStat(stats.recentMean)} · mejor ${formatStat(stats.best)} · ${stats.count}×`,
        })
      : '';

    const header = h(
      'div',
      { className: 'alg-card-head' },
      h('h4', {
        textContent: caseTitle(c),
        title: 'Ver la ficha completa',
        dataset: { open: c.id },
      }),
      this.communityCounts[c.id]
        ? h('span', {
            className: 'community-count',
            textContent: `+${this.communityCounts[c.id]} comunidad`,
            title: 'Algoritmos compartidos por la comunidad',
            dataset: { open: c.id },
          })
        : '',
      statsLine,
      h('label', { className: 'alg-check' }, check, 'Practicar'),
    );
    const level = knowledgeOf(prefs, c.id);
    const rating = ratingButtons(c.id, level);
    const meta = h('div', { className: 'alg-meta' });
    const suggestion = suggestedKnowledge(prefs, c);
    if (suggestion && suggestion !== level) {
      meta.append(
        button(
          `Tus tiempos dicen: ${KNOWLEDGE_LABEL[suggestion]}`,
          {
            className: `suggest level-${suggestion}`,
            title: 'Según la media de tus últimos 5 intentos. Pulsa para aplicarlo.',
          },
          { action: 'rate-suggested', case: c.id, level: suggestion },
        ),
      );
    }
    const due = reviewLabel(prefs.review[c.id]);
    if (due)
      meta.append(h('span', { className: due === 'Repasar hoy' ? 'due' : '', textContent: due }));
    const recog = recognitionRate(prefs, c.id);
    if (recog !== null) meta.append(h('span', { textContent: `${recog} % reconocido` }));

    const list = h('ol', { className: 'alg-list' });
    for (const { alg, custom } of visible) {
      const isFav = alg === fav;
      const star = button(
        isFav ? '★' : '☆',
        {
          className: `star${isFav ? ' on' : ''}`,
          title: isFav ? 'Tu favorito (el que se usa al practicar)' : 'Marcar como favorito',
        },
        { action: 'favorite', case: c.id, alg },
      );
      const li = h(
        'li',
        { className: isFav ? 'fav' : '' },
        star,
        h('code', { textContent: alg }),
        replayButton(c.id, alg, '▶'),
      );
      if (custom) {
        li.append(
          h('span', { className: 'mine', textContent: 'mío' }),
          button(
            '✕',
            { className: 'link-btn', title: 'Borrar este algoritmo' },
            {
              action: 'delete-custom',
              case: c.id,
              alg,
            },
          ),
        );
      }
      list.append(li);
    }

    const footer = h('div', { className: 'alg-card-foot' });
    if (algs.length > VISIBLE_ALGS) {
      footer.append(
        button(
          expanded ? 'Ver menos' : `Ver ${algs.length - VISIBLE_ALGS} más`,
          { className: 'link-btn' },
          {
            action: 'expand',
            case: c.id,
          },
        ),
      );
    }
    if (this.adding === c.id) {
      const input = h('input', {
        name: 'new-alg',
        value: this.addDraft,
        placeholder: "p. ej. R U R' U R U2 R'",
        autocomplete: 'off',
        spellcheck: false,
      });
      const form = h(
        'form',
        { className: 'alg-add' },
        input,
        button('Guardar', { type: 'submit' }),
        button('Cancelar', { className: 'link-btn' }, { action: 'cancel-add' }),
      );
      form.dataset.case = c.id;
      footer.append(form);
      if (this.addError)
        footer.append(h('p', { className: 'auth-error', textContent: this.addError }));
    } else {
      footer.append(
        button('+ Añadir el mío', { className: 'link-btn' }, { action: 'add', case: c.id }),
      );
    }

    const info = h(
      'div',
      { className: 'alg-info' },
      header,
      rating,
      meta.childElementCount ? meta : '',
      list,
      footer,
    );
    const pic = h(
      'div',
      { className: 'alg-diagram', title: 'Ver la ficha completa', dataset: { open: c.id } },
      diagram(c),
    );
    return h(
      'article',
      { className: `alg-card level-${level}${selected ? ' selected' : ''}` },
      pic,
      info,
    );
  }

  private onListClick(e: Event): void {
    // Dibujo o nombre del caso: abrir su ficha
    const opener = (e.target as HTMLElement).closest<HTMLElement>('[data-open]');
    if (opener) {
      const c = ALL_CASES.get(opener.dataset.open!);
      if (c) this.detail.open(c);
      return;
    }
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!btn) return;
    const prefs = this.host.prefs();
    const id = btn.dataset.case ?? '';
    switch (btn.dataset.action) {
      case 'rate':
        this.rate(id, btn.dataset.level as Knowledge, true);
        break;
      case 'rate-suggested':
        this.rate(id, btn.dataset.level as Knowledge);
        break;
      case 'favorite':
        prefs.favorites[id] = btn.dataset.alg!;
        this.host.save();
        break;
      case 'expand':
        if (this.expanded.has(id)) this.expanded.delete(id);
        else this.expanded.add(id);
        break;
      case 'add':
        this.adding = id;
        this.addDraft = '';
        this.addError = '';
        break;
      case 'cancel-add':
        this.adding = null;
        break;
      case 'delete-custom': {
        if (!confirm(`¿Borrar el algoritmo "${btn.dataset.alg}"?`)) return;
        const left = (prefs.custom[id] ?? []).filter((a) => a !== btn.dataset.alg);
        if (left.length) prefs.custom[id] = left;
        else delete prefs.custom[id];
        if (prefs.favorites[id] === btn.dataset.alg) delete prefs.favorites[id];
        this.host.save();
        break;
      }
      case 'select-group': {
        const ids = ALG_CASES[this.set]
          .filter((c) => c.group === btn.dataset.group)
          .map((c) => c.id);
        const all = ids.every((cid) => prefs.selected.includes(cid));
        prefs.selected = all
          ? prefs.selected.filter((cid) => !ids.includes(cid))
          : [...new Set([...prefs.selected, ...ids])];
        this.host.save();
        break;
      }
      default:
        return;
    }
    this.renderList();
  }

  /**
   * Puntúa un caso. Con `toggle` (en la lista), pulsar el nivel que ya tiene lo
   * deja sin puntuar; en la práctica siempre fija el nivel.
   */
  private rate(caseId: string, level: Knowledge, toggle = false): void {
    const prefs = this.host.prefs();
    const same = knowledgeOf(prefs, caseId) === level;
    setKnowledge(prefs, caseId, toggle && same ? null : level);
    this.host.save();
  }

  private renderProgress(): void {
    const prefs = this.host.prefs();
    const ids = ALG_CASES[this.set].map((c) => c.id);
    const summary = knowledgeSummary(prefs, ids);
    const total = ids.length;
    const levels: KnowledgeFilter[] = [...KNOWLEDGE_LEVELS, 'none'];
    const label = (l: KnowledgeFilter) => (l === 'none' ? 'Sin puntuar' : KNOWLEDGE_LABEL[l]);

    const bar = h('div', { className: 'progress-bar' });
    for (const l of levels) {
      if (!summary[l]) continue;
      const seg = h('span', { className: `seg level-${l}` });
      seg.style.flexGrow = String(summary[l]);
      seg.title = `${label(l)}: ${summary[l]}`;
      bar.append(seg);
    }

    const chips = levels.map((l) =>
      button(
        `${label(l)} ${summary[l]}`,
        {
          className: `level-filter level-${l}${this.levelFilter === l ? ' active' : ''}`,
          title: this.levelFilter === l ? 'Quitar el filtro' : `Ver solo "${label(l)}"`,
        },
        { action: 'filter-level', level: l },
      ),
    );
    const known = summary.good;
    const pending = summary.bad + summary.medium;
    const practiceWeak = button(
      `Practicar flojos · ${pending}`,
      { className: 'link-btn', disabled: pending === 0 },
      { action: 'practice-weak' },
    );
    const dueCount = dueCases(prefs, ids).length;
    const reviewBtn = button(
      `Repaso de hoy · ${dueCount}`,
      {
        className: `review-btn${dueCount ? ' has-due' : ''}`,
        disabled: dueCount === 0,
        title: dueCount
          ? 'Los casos cuyo repaso toca hoy según tus puntuaciones'
          : 'Nada pendiente: puntúa casos y la app te dirá cuándo repasarlos',
      },
      { action: 'review' },
    );
    const selected = new Set(this.selectedInSet());
    const paths = LEARNING_PATHS.filter((p) => p.set === this.set).map((p) => {
      const active =
        p.caseIds.length === selected.size && p.caseIds.every((id) => selected.has(id));
      return button(
        `${p.name} (${p.caseIds.length})`,
        { className: `path-link${active ? ' active' : ''}`, title: p.description },
        { action: 'path', path: p.id },
      );
    });
    this.progress.replaceChildren(
      h(
        'div',
        { className: 'progress-head' },
        h(
          'div',
          { className: 'progress-score' },
          h('strong', { textContent: `${known}` }),
          h('span', { textContent: `/${total} dominados` }),
          h('span', {
            className: 'progress-pct',
            textContent: `${Math.round((known / total) * 100)} %`,
          }),
        ),
        h('div', { className: 'progress-actions' }, practiceWeak, reviewBtn),
      ),
      bar,
      h('div', { className: 'level-filters' }, ...chips),
      paths.length
        ? h(
            'div',
            { className: 'paths' },
            h('span', { className: 'muted', textContent: 'Rutas' }),
            ...paths,
          )
        : '',
    );
  }

  private onProgressClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!btn) return;
    btn.blur();
    const prefs = this.host.prefs();
    if (btn.dataset.action === 'filter-level') {
      const level = btn.dataset.level as KnowledgeFilter;
      this.levelFilter = this.levelFilter === level ? null : level;
    } else if (btn.dataset.action === 'practice-weak') {
      // Practicar justo los casos flojos de este grupo (los de otros grupos se mantienen)
      const setIds = new Set(ALG_CASES[this.set].map((c) => c.id));
      const weak = [...setIds].filter((id) => ['bad', 'medium'].includes(knowledgeOf(prefs, id)));
      prefs.selected = [...prefs.selected.filter((id) => !setIds.has(id)), ...weak];
      this.host.save();
      this.startPractice();
      return;
    } else if (btn.dataset.action === 'review') {
      this.startPractice(true);
      return;
    } else if (btn.dataset.action === 'path') {
      // Seleccionar la ruta en este grupo y mostrar solo sus casos
      const path = LEARNING_PATHS.find((p) => p.id === btn.dataset.path)!;
      const setIds = new Set(ALG_CASES[this.set].map((c) => c.id));
      prefs.selected = [...prefs.selected.filter((id) => !setIds.has(id)), ...path.caseIds];
      this.onlySelected = true;
      this.onlySelectedBox.checked = true;
      this.levelFilter = null;
      this.host.save();
    }
    this.renderList();
  }

  private onListChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.dataset.action !== 'select') return;
    const prefs = this.host.prefs();
    const id = input.dataset.case!;
    prefs.selected = input.checked
      ? [...new Set([...prefs.selected, id])]
      : prefs.selected.filter((s) => s !== id);
    this.host.save();
    this.renderList();
  }

  private onAddSubmit(e: Event): void {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const c = ALL_CASES.get(form.dataset.case ?? '');
    if (!c) return;
    const prefs = this.host.prefs();
    const alg = cleanAlg(this.addDraft);
    const error = validateAlg(c, alg, prefs, { allowRewrite: true });
    if (error) {
      this.addError = error;
    } else {
      prefs.custom[c.id] = [...(prefs.custom[c.id] ?? []), alg];
      prefs.favorites[c.id] = alg; // lo normal es añadir el que uno usa
      this.adding = null;
      this.addError = '';
      this.host.save();
    }
    this.renderList();
  }

  // ---------- Práctica ----------

  private practiceIds(): string[] {
    if (this.reviewMode) {
      return dueCases(
        this.host.prefs(),
        ALG_CASES[this.set].map((c) => c.id),
      );
    }
    return this.selectedInSet();
  }

  private startPractice(review = false): void {
    this.reviewMode = review;
    if (this.practiceIds().length === 0) return;
    this.practicing = true;
    this.lastResult = null;
    this.timer.holdMs = this.host.holdMs();
    this.timer.cancel();
    this.browse.hidden = true;
    this.practice.hidden = false;
    this.nextCase();
  }

  stopPractice(): void {
    this.practicing = false;
    this.timer.cancel();
    this.practice.hidden = true;
    this.browse.hidden = false;
    this.renderList();
  }

  private nextCase(): void {
    const prefs = this.host.prefs();
    const id = pickNextCase(this.practiceIds(), this.currentCase?.id ?? null, Math.random, (cid) =>
      practiceWeight(prefs, cid),
    );
    this.currentCase = id ? ALL_CASES.get(id)! : null;
    this.currentSetup = this.currentCase ? setupScramble(this.currentCase) : '';
    this.revealed = false;
    this.renderPractice();
  }

  /** Repaso terminado: no queda nada pendiente para hoy. */
  private renderReviewDone(): void {
    this.practice.replaceChildren(
      h(
        'div',
        { className: 'review-done' },
        h('h2', { textContent: 'Repaso de hoy terminado' }),
        h('p', {
          className: 'muted',
          textContent:
            'Cada caso quedó programado según tu puntuación: los que vas bien vuelven en unos días; los que vas mal, pronto.',
        }),
        button('← Volver a la lista', { className: 'link-btn' }, { action: 'exit' }),
      ),
    );
  }

  private renderPractice(): void {
    const c = this.currentCase;
    if (!c) {
      if (this.reviewMode) this.renderReviewDone();
      return;
    }
    const prefs = this.host.prefs();
    const count = this.practiceIds().length;

    const top = h(
      'div',
      { className: 'practice-top' },
      button('← Volver a la lista', { className: 'link-btn' }, { action: 'exit' }),
      h('span', {
        className: 'muted',
        textContent: this.reviewMode
          ? `Repaso de hoy · ${count} pendiente${count === 1 ? '' : 's'} · puntúa cada caso para programar el siguiente repaso`
          : `${this.set.toUpperCase()} · ${count} caso${count === 1 ? '' : 's'} en práctica`,
      }),
    );

    const setup = h(
      'div',
      { className: 'practice-setup' },
      h('div', {
        className: 'muted',
        textContent: 'Haz este scramble desde el cubo resuelto (amarillo arriba, verde al frente):',
      }),
      h('div', { className: 'scramble', textContent: this.currentSetup }),
    );

    const caseBox = h('div', { className: 'practice-case' });
    if (this.revealed) {
      caseBox.append(
        h('div', { className: 'alg-diagram big' }, diagram(c).cloneNode(true)),
        h(
          'div',
          {},
          h('strong', { textContent: caseTitle(c) }),
          h(
            'div',
            {},
            h('code', { textContent: favoriteAlg(c, prefs) }),
            ' ',
            replayButton(c.id, favoriteAlg(c, prefs)),
          ),
        ),
      );
    } else {
      caseBox.append(
        button('Ver caso y algoritmo', { className: 'link-btn' }, { action: 'reveal' }),
      );
    }

    const timeEl = h('div', { className: 'time practice-time', textContent: '0.00' });
    timeEl.dataset.tone = 'idle';
    const hint = h('div', {
      className: 'hint',
      textContent: HOLD_HINT,
    });
    const area = h('div', { className: 'timer-area practice-area' }, timeEl, hint);
    area.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        this.press(performance.now());
      },
      { passive: false },
    );
    area.addEventListener(
      'touchend',
      (e) => {
        e.preventDefault();
        this.release(performance.now());
      },
      { passive: false },
    );
    // El navegador puede cancelar el toque (gesto del sistema, llamada…): no dejar el hold colgado
    area.addEventListener('touchcancel', () => this.timer.cancel());

    const last = this.lastResult;
    const lastBox = h('div', { className: 'practice-last' });
    if (last) {
      const stats = caseStats(prefs, last.c.id);
      lastBox.append(
        h('span', { textContent: `Último: ${caseTitle(last.c)} ` }),
        h('strong', { textContent: formatMs(last.ms) }),
        h('span', {
          className: 'muted',
          textContent: ` · ⌀ ${formatStat(stats.recentMean)} · mejor ${formatStat(stats.best)} · ${stats.count}×`,
        }),
        h(
          'div',
          {},
          h('code', { textContent: favoriteAlg(last.c, prefs) }),
          ' ',
          replayButton(last.c.id, favoriteAlg(last.c, prefs)),
        ),
        h(
          'div',
          { className: 'practice-rate' },
          h('span', { className: 'muted', textContent: '¿Qué tal lo sabes? ' }),
          ratingButtons(last.c.id, knowledgeOf(prefs, last.c.id), true),
        ),
        button('No cuenta (borrar este tiempo)', { className: 'link-btn' }, { action: 'undo' }),
      );
    }

    const skip = button('Saltar caso', { className: 'link-btn' }, { action: 'skip' });
    this.practice.replaceChildren(top, setup, caseBox, area, lastBox, skip);
  }

  private onPracticeClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!btn) return;
    btn.blur();
    switch (btn.dataset.action) {
      case 'exit':
        this.stopPractice();
        break;
      case 'rate':
        this.rate(btn.dataset.case!, btn.dataset.level as Knowledge);
        this.afterPracticeRating();
        break;
      case 'reveal':
        this.revealed = true;
        this.renderPractice();
        break;
      case 'skip':
        this.timer.cancel();
        this.nextCase();
        break;
      case 'undo': {
        const last = this.lastResult;
        if (!last) return;
        const times = this.host.prefs().times[last.c.id] ?? [];
        const i = times.lastIndexOf(last.ms);
        if (i >= 0) times.splice(i, 1);
        if (times.length === 0) delete this.host.prefs().times[last.c.id];
        this.lastResult = null;
        this.host.save();
        this.renderPractice();
        break;
      }
    }
  }

  /** Tecla/pantalla pulsada durante la práctica. */
  press(now: number): void {
    if (!this.practicing) return;
    const result = this.timer.press(now);
    if (result && this.currentCase) {
      recordTime(this.host.prefs(), this.currentCase.id, result.timeMs);
      this.lastResult = { c: this.currentCase, ms: Math.round(result.timeMs) };
      this.host.save();
      this.nextCase();
    }
  }

  release(now: number): void {
    if (this.practicing) this.timer.release(now);
  }

  cancel(): void {
    this.timer.cancel();
  }

  get timerState() {
    return this.timer.state;
  }

  /** Llamar en cada frame mientras se practica. */
  frame(now: number): void {
    if (!this.practicing) return;
    this.timer.update(now);
    const timeEl = this.practice.querySelector<HTMLElement>('.practice-time');
    const hint = this.practice.querySelector<HTMLElement>('.practice-area .hint');
    if (!timeEl || !hint) return;
    const rest = this.lastResult ? formatMs(this.lastResult.ms) : '0.00';
    renderTimer(
      timeEl,
      hint,
      timerView(this.timer, now, this.timer.state === 'stopped' ? rest : '0.00'),
    );
    const busy = ['ready', 'running', 'holding'].includes(this.timer.state);
    this.root.classList.toggle('practice-timing', this.timer.state === 'running' || busy);
  }

  /** En el repaso, si el caso en pantalla ya no está pendiente, pasar al siguiente. */
  private afterPracticeRating(): void {
    if (this.reviewMode && this.currentCase && !this.practiceIds().includes(this.currentCase.id)) {
      this.nextCase();
    } else {
      this.renderPractice();
    }
  }

  // ---------- Reconocimiento ----------

  private startRecognition(): void {
    if (this.practicing) this.stopPractice();
    const selected = new Set(this.selectedInSet());
    const all = ALG_CASES[this.set];
    // Los marcados para practicar; si hay menos de 2, todo el grupo
    const pool = all.filter((c) => selected.has(c.id));
    this.recogPool = pool.length >= 2 ? pool : [...all];
    this.recognizing = true;
    this.recogScore = { right: 0, total: 0, ms: 0 };
    this.recogCase = null;
    this.browse.hidden = true;
    this.recognize.hidden = false;
    this.nextRecognition();
  }

  private stopRecognition(): void {
    if (this.recogTimer) clearTimeout(this.recogTimer);
    this.recogTimer = null;
    this.recognizing = false;
    this.recognize.hidden = true;
    this.browse.hidden = false;
    this.renderList();
  }

  private nextRecognition(): void {
    const prefs = this.host.prefs();
    const id = pickNextCase(
      this.recogPool.map((c) => c.id),
      this.recogCase?.id ?? null,
      Math.random,
      (cid) => {
        // Lo que más se falla sale más
        const rate = recognitionRate(prefs, cid);
        return rate === null ? 2 : 1 + (100 - rate) / 25;
      },
    );
    this.recogCase = ALL_CASES.get(id!)!;
    // En el grupo de distractores: todo el grupo (F2L/OLL/PLL), no solo los marcados
    this.recogOptions = recognitionChoices(this.recogCase, ALG_CASES[this.set]);
    this.recogAnswer = null;
    this.recogAuf = Math.floor(Math.random() * 4);
    this.renderRecognition();
    this.recogShownAt = performance.now();
  }

  private recogAuf = 0;

  private answer(index: number): void {
    const c = this.recogCase;
    const picked = this.recogOptions[index];
    if (!c || !picked || this.recogAnswer) return;
    const ms = performance.now() - this.recogShownAt;
    const right = picked.id === c.id;
    this.recogAnswer = { picked, ms };
    this.recogScore.total++;
    if (right) {
      this.recogScore.right++;
      this.recogScore.ms += ms;
    }
    recordRecognition(this.host.prefs(), c.id, right);
    this.host.save();
    this.renderRecognition();
    // Si fallas, más tiempo para ver cuál era
    this.recogTimer = setTimeout(() => this.nextRecognition(), right ? 700 : 2200);
  }

  private renderRecognition(): void {
    const c = this.recogCase;
    if (!c) return;
    const { right, total, ms } = this.recogScore;
    const avg = right ? formatMs(ms / right) : '—';
    const top = h(
      'div',
      { className: 'practice-top' },
      button('← Volver a la lista', { className: 'link-btn' }, { action: 'exit' }),
      h('span', {
        className: 'muted',
        textContent: `Reconocer ${this.set.toUpperCase()} · ${this.recogPool.length} casos · aciertos ${right}/${total} · ⌀ ${avg}`,
      }),
    );
    const pic = h(
      'div',
      { className: 'alg-diagram recog-diagram' },
      renderCaseDiagram(c.set, c.algs[0]!, { auf: this.recogAuf, arrows: false }),
    );
    const answer = this.recogAnswer;
    const options = h(
      'div',
      { className: 'recog-options' },
      ...this.recogOptions.map((o, i) => {
        let state = '';
        if (answer) {
          if (o.id === c.id) state = ' correct';
          else if (o.id === answer.picked.id) state = ' wrong';
        }
        return button(
          `${i + 1}. ${caseTitle(o)}`,
          { className: `recog-option${state}`, disabled: !!answer },
          { action: 'answer', index: String(i) },
        );
      }),
    );
    let feedback: HTMLElement;
    if (!answer) {
      feedback = h('p', {
        className: 'muted',
        textContent: '¿Qué caso es? Pulsa la opción o las teclas 1-4 (Esc para salir).',
      });
    } else if (answer.picked.id === c.id) {
      feedback = h('p', { className: 'recog-ok', textContent: `¡Bien! ${formatMs(answer.ms)}` });
    } else {
      feedback = h(
        'p',
        { className: 'recog-bad' },
        `Era ${caseTitle(c)} · `,
        h('code', { textContent: favoriteAlg(c, this.host.prefs()) }),
        ' ',
        replayButton(c.id, favoriteAlg(c, this.host.prefs())),
      );
    }
    this.recognize.replaceChildren(top, pic, options, feedback);
  }

  /** Los datos cambiaron (p. ej. llegaron de otro navegador). */
  private async loadCommunityCounts(): Promise<void> {
    try {
      this.communityCounts = await this.host.community.summary();
      if (!this.practicing && !this.recognizing) this.renderList();
    } catch {
      // Sin servidor: sin contadores
    }
  }

  refresh(): void {
    this.detail.refresh();
    if (this.recognizing) return;
    if (this.practicing) {
      if (this.practiceIds().length === 0) this.stopPractice();
    } else {
      this.renderList();
    }
  }
}

/** Pantallas donde la guía cabe a la derecha; en las más angostas va arriba y plegable. */
const WIDE_LAYOUT = '(min-width: 1100px)';

/**
 * Panel lateral fijo con la guía de notación. En pantallas anchas está siempre
 * abierto a la derecha; en las angostas se muestra arriba, plegado.
 */
function notationPanel(): HTMLElement {
  const details = h(
    'details',
    { className: 'notation-details' },
    h('summary', { textContent: 'Notación' }),
    h('p', {
      className: 'notation-lead',
      textContent:
        'Amarillo arriba, verde al frente. En color la capa que gira; la flecha, el sentido.',
    }),
    renderNotation(),
  );
  const media = window.matchMedia(WIDE_LAYOUT);
  const sync = () => {
    details.open = media.matches;
  };
  sync();
  media.addEventListener('change', sync);
  // En la vista ancha no se puede plegar: siempre a la vista
  details.addEventListener('toggle', () => {
    if (media.matches && !details.open) details.open = true;
  });
  return h('aside', { className: 'notation-side', ariaLabel: 'Guía de notación' }, details);
}

/** Guía de notación (contenido fijo, se genera una vez). */
function renderNotation(): HTMLElement {
  const sections = NOTATION.map((section) => {
    const tiles = section.items.filter((item) => item.move);
    const lines = section.items.filter((item) => !item.move);
    return h(
      'section',
      { className: 'notation-section' },
      h('h3', { textContent: section.title }),
      section.intro ? h('p', { className: 'notation-note', textContent: section.intro }) : '',
      tiles.length
        ? h(
            'div',
            { className: 'notation-tiles' },
            ...tiles.map((item) =>
              h(
                'div',
                { className: 'notation-tile', title: item.text },
                h('div', { className: 'notation-diagram' }, renderMoveDiagram(item.move!)),
                h('code', { className: 'notation-move', textContent: item.title }),
                h('span', { textContent: item.text }),
              ),
            ),
          )
        : '',
      ...lines.map((item) =>
        h(
          'div',
          { className: 'notation-line' },
          h('code', { textContent: item.title }),
          h('span', { textContent: item.text }),
        ),
      ),
    );
  });
  return h('div', { className: 'notation' }, ...sections);
}
