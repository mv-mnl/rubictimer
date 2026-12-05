/**
 * Ficha de un caso: todo lo de ese caso en grande (dibujo, puntuación, tiempos,
 * repasos) y todos sus algoritmos: los de base, los tuyos y los de la comunidad,
 * con su validación y la puntuación de 1 a 5 ★ que les da la comunidad.
 */
import type { AlgCase } from '../algorithms/cfop';
import { moveCount } from '../algorithms/normalize';
import {
  algKey,
  caseStats,
  cleanAlg,
  favoriteAlg,
  knowledgeOf,
  recognitionRate,
  reviewLabel,
  setKnowledge,
  validateAlg,
  equivalentAlg,
  type AlgPrefs,
  type Knowledge,
} from '../algorithms/trainer';
import { formatMs, formatStat } from '../format';
import { ApiError } from '../sync/client';
import type { CaseCommunity, CommunityClient, Rating } from '../sync/community';
import { AlgBuilder } from './algBuilder';
import { renderCaseDiagram } from './algDiagram';
import { button, caseTitle, h, ratingButtons, replayButton } from './algWidgets';

export interface CaseDetailHost {
  prefs(): AlgPrefs;
  save(): void;
  community: CommunityClient;
  /** Usuario con sesión, o `null`. */
  username(): string | null;
  /** Abrir el inicio de sesión (para compartir o votar hace falta cuenta). */
  requestLogin(): void;
  /** Algo cambió (puntuación, favorito, algoritmos): refrescar la lista. */
  changed(): void;
}

type Source = 'base' | 'mine' | 'community';

interface Row {
  alg: string;
  key: string;
  source: Source;
  /** Autor si está publicado en la comunidad. */
  author: string | null;
  communityId: number | null;
  /** Es otra forma de escribir este algoritmo de la lista (mismos giros). */
  sameAs: string | null;
  /** Lo publicó el usuario actual. */
  ownCommunity: boolean;
  rating: Rating | null;
  moves: number;
}

type CommunityState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; data: CaseCommunity };

export class CaseDetail {
  private readonly dialog: HTMLDialogElement;
  private readonly host: CaseDetailHost;
  private current: AlgCase | null = null;
  private community: CommunityState = { status: 'loading' };
  private message: { text: string; error: boolean } | null = null;
  private draft = '';
  private shareDraft = true;
  private busy = false;
  /** Fila resaltada: el algoritmo de la lista igual al que se intentó añadir. */
  private highlight: string | null = null;
  private readonly builder: AlgBuilder;

  constructor(host: CaseDetailHost) {
    this.host = host;
    this.builder = new AlgBuilder({
      prefs: () => this.host.prefs(),
      save: (c, alg) => this.saveBuilt(c, alg),
    });
    this.dialog = h('dialog', { className: 'case-detail' });
    // Clic fuera del contenido (en el fondo) = cerrar
    this.dialog.addEventListener('click', (e) => {
      if (e.target === this.dialog) this.dialog.close();
      else if (!this.onReplayClick(e)) void this.onClick(e);
    });
    this.dialog.addEventListener('change', (e) => this.onChange(e));
    this.dialog.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.name === 'detail-alg') this.draft = input.value;
    });
    this.dialog.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.addAlg();
    });
    this.dialog.addEventListener('close', () => {
      this.current = null;
      this.host.changed();
    });
    document.body.append(this.dialog);
  }

  get isOpen(): boolean {
    return this.dialog.open;
  }

  open(c: AlgCase): void {
    this.current = c;
    this.message = null;
    this.highlight = null;
    this.draft = '';
    this.shareDraft = true;
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
    this.lastUser = this.host.username();
    void this.loadCommunity();
  }

  private lastUser: string | null = null;

  /**
   * Los datos locales cambiaron (sincronización, inicio o cierre de sesión):
   * volver a dibujar y, si cambió el usuario, recargar sus votos.
   */
  refresh(): void {
    if (!this.current) return;
    const user = this.host.username();
    if (user !== this.lastUser) {
      this.lastUser = user;
      void this.loadCommunity();
    } else {
      this.render();
    }
  }

  private async loadCommunity(): Promise<void> {
    const c = this.current;
    if (!c) return;
    this.community = { status: 'loading' };
    this.render();
    try {
      const data = await this.host.community.caseData(c.id);
      if (this.current?.id !== c.id) return;
      this.community = { status: 'ok', data };
    } catch (err) {
      this.community = {
        status: 'error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Sin conexión con el servidor: solo se muestran los algoritmos de base y los tuyos.',
      };
    }
    this.render();
  }

  // ---------- Datos ----------

  private rows(c: AlgCase): Row[] {
    const prefs = this.host.prefs();
    const data = this.community.status === 'ok' ? this.community.data : null;
    const published = new Map((data?.algs ?? []).map((a) => [a.key, a]));
    // Por texto: tu forma de escribir un algoritmo de la lista sale aparte
    const rows = new Map<string, Row>();
    const add = (alg: string, source: Source) => {
      const key = algKey(alg);
      if (rows.has(alg)) return;
      const twin = [...rows.values()].find((r) => r.key === key);
      // Uno de la comunidad igual a uno que ya se ve no se repite
      if (twin && source === 'community') return;
      const pub = twin ? undefined : published.get(key);
      rows.set(alg, {
        alg,
        key,
        source,
        sameAs: twin?.alg ?? null,
        author: pub?.author ?? null,
        communityId: pub?.id ?? null,
        ownCommunity: pub?.mine ?? false,
        rating: data?.ratings[key] ?? null,
        moves: moveCount(alg),
      });
    };
    for (const alg of c.algs) add(alg, 'base');
    for (const alg of prefs.custom[c.id] ?? []) add(alg, 'mine');
    for (const a of data?.algs ?? []) add(a.alg, 'community');

    const fav = favoriteAlg(c, prefs);
    const score = (r: Row) => r.rating?.avg ?? -1;
    // Favorito, luego los mejor puntuados por la comunidad, luego los más cortos
    return [...rows.values()].sort(
      (a, b) =>
        Number(b.alg === fav) - Number(a.alg === fav) ||
        score(b) - score(a) ||
        (b.rating?.count ?? 0) - (a.rating?.count ?? 0) ||
        a.moves - b.moves,
    );
  }

  // ---------- Dibujo ----------

  private render(): void {
    const c = this.current;
    if (!c) return;
    const prefs = this.host.prefs();
    const stats = caseStats(prefs, c.id);
    const recog = recognitionRate(prefs, c.id);
    const review = reviewLabel(prefs.review[c.id]);
    const selected = prefs.selected.includes(c.id);

    const practice = h('input', { type: 'checkbox', checked: selected, name: 'detail-practice' });
    const recent = (prefs.times[c.id] ?? []).slice(-10).map(formatMs).join(' · ');
    const facts = [
      stats.count
        ? `⌀ ${formatStat(stats.recentMean)} · mejor ${formatStat(stats.best)} · ${stats.count} intentos`
        : 'Aún no lo has practicado',
      review ? `📅 ${review}` : '',
      recog !== null ? `🔍 ${recog} % reconocido` : '',
    ].filter(Boolean);

    const head = h(
      'header',
      { className: 'detail-head' },
      h('div', { className: 'detail-diagram' }, renderCaseDiagram(c.set, c.algs[0]!)),
      h(
        'div',
        { className: 'detail-info' },
        h('h2', { textContent: caseTitle(c) }),
        h('p', { className: 'muted', textContent: `${c.set.toUpperCase()} · ${c.group}` }),
        ratingButtons(c.id, knowledgeOf(prefs, c.id)),
        h('label', { className: 'alg-check' }, practice, 'Practicar este caso'),
        ...facts.map((t) => h('p', { className: 'detail-fact', textContent: t })),
        recent ? h('p', { className: 'detail-fact muted', textContent: `Últimos: ${recent}` }) : '',
      ),
      button('✕', { className: 'detail-close', title: 'Cerrar (Esc)' }, { action: 'close' }),
    );

    this.dialog.replaceChildren(
      head,
      this.renderAlgs(c),
      this.renderAddForm(),
      this.message
        ? h('p', {
            className: this.message.error ? 'auth-error' : 'detail-ok',
            textContent: this.message.text,
          })
        : '',
    );

    const input = this.dialog.querySelector<HTMLInputElement>('input[name="detail-alg"]');
    if (input && document.activeElement?.getAttribute('name') === 'detail-alg') input.focus();
  }

  private renderAlgs(c: AlgCase): HTMLElement {
    const prefs = this.host.prefs();
    const fav = favoriteAlg(c, prefs);
    const loggedIn = this.host.community.loggedIn;

    const status =
      this.community.status === 'loading'
        ? h('p', { className: 'muted', textContent: 'Cargando algoritmos de la comunidad…' })
        : this.community.status === 'error'
          ? h('p', { className: 'muted', textContent: `⚠ ${this.community.message}` })
          : '';

    const rows = this.rows(c).map((r) => {
      const isFav = r.alg === fav;
      const star = button(
        isFav ? '★' : '☆',
        {
          className: `star${isFav ? ' on' : ''}`,
          title: isFav ? 'Tu favorito (el que se usa al practicar)' : 'Usar como favorito',
        },
        { action: 'favorite', alg: r.alg, source: r.source },
      );

      const badges = h('div', { className: 'detail-badges' });
      badges.append(
        h('span', {
          className: 'badge-ok',
          textContent: '✔ Validado',
          title: 'Comprobado con el simulador: resuelve este caso',
        }),
      );
      badges.append(h('span', { className: 'muted', textContent: `${r.moves} mov.` }));
      if (r.source === 'base') badges.append(h('span', { className: 'src', textContent: 'Base' }));
      if (r.source === 'mine')
        badges.append(h('span', { className: 'src mine', textContent: 'Mío' }));
      if (r.sameAs)
        badges.append(
          h('span', {
            className: 'muted same-as',
            textContent: `= ${r.sameAs}`,
            title: 'Tu forma de escribirlo: hace exactamente los mismos giros que este',
          }),
        );
      if (r.author) {
        badges.append(
          h('span', {
            className: 'src community',
            textContent: r.ownCommunity ? '👥 Compartido por ti' : `👥 ${r.author}`,
          }),
        );
      }

      const actions = h('div', { className: 'detail-actions' });
      actions.append(replayButton(c.id, r.alg));
      if (r.source === 'mine' && !r.author && !r.sameAs && this.community.status === 'ok') {
        actions.append(
          button(
            'Compartir',
            { className: 'link-btn', title: 'Publicarlo para toda la comunidad' },
            {
              action: 'share',
              alg: r.alg,
            },
          ),
        );
      }
      if (r.ownCommunity && r.communityId !== null) {
        actions.append(
          button(
            'Dejar de compartir',
            { className: 'link-btn' },
            {
              action: 'unshare',
              id: String(r.communityId),
            },
          ),
        );
      }
      if (r.source === 'mine') {
        actions.append(
          button(
            '✕',
            { className: 'link-btn', title: 'Quitar de mis algoritmos' },
            {
              action: 'delete-mine',
              alg: r.alg,
            },
          ),
        );
      }

      return h(
        'li',
        {
          className: `detail-alg${isFav ? ' fav' : ''}${r.alg === this.highlight ? ' same' : ''}`,
        },
        star,
        h('div', { className: 'detail-alg-main' }, h('code', { textContent: r.alg }), badges),
        this.renderStars(r, loggedIn),
        actions,
      );
    });

    return h(
      'section',
      { className: 'detail-algs' },
      h(
        'h3',
        {},
        'Algoritmos ',
        h('small', { className: 'muted', textContent: String(rows.length) }),
      ),
      status,
      h('ol', {}, ...rows),
      h(
        'div',
        { className: 'detail-build' },
        button(
          '🧊 Crear el mío con el cubo 3D',
          {
            className: 'primary',
            title: 'Elige movimientos y comprueba con ▶ si resuelven el caso',
          },
          { action: 'build', alg: '' },
        ),
      ),
    );
  }

  /** Puntuación de la comunidad y tus estrellas (1-5). */
  private renderStars(r: Row, loggedIn: boolean): HTMLElement {
    const box = h('div', { className: 'detail-stars' });
    if (this.community.status !== 'ok') return box;
    const avg = r.rating?.avg;
    const count = r.rating?.count ?? 0;
    box.append(
      h('span', {
        className: 'stars-avg',
        textContent: avg !== null && avg !== undefined ? `★ ${avg.toFixed(1)}` : '★ —',
        title: `${count} voto${count === 1 ? '' : 's'} de la comunidad`,
      }),
      h('small', { className: 'muted', textContent: `(${count})` }),
    );
    const mine = r.rating?.mine ?? 0;
    const picker = h('span', {
      className: 'stars-pick',
      title: loggedIn
        ? 'Tu puntuación (pulsa la misma para quitarla)'
        : 'Inicia sesión para puntuar',
    });
    for (let i = 1; i <= 5; i++) {
      picker.append(
        button(
          i <= mine ? '★' : '☆',
          { className: i <= mine ? 'on' : '' },
          {
            action: 'stars',
            alg: r.alg,
            key: r.key,
            stars: String(i),
          },
        ),
      );
    }
    box.append(picker);
    return box;
  }

  private renderAddForm(): HTMLElement {
    const loggedIn = this.host.community.loggedIn;
    const share = h('input', {
      type: 'checkbox',
      name: 'detail-share',
      checked: loggedIn && this.shareDraft,
      disabled: !loggedIn,
    });
    return h(
      'form',
      { className: 'detail-add' },
      h('input', {
        name: 'detail-alg',
        value: this.draft,
        placeholder: "¿Usas otro? Escríbelo aquí, p. ej. R U R' U R U2 R'",
        autocomplete: 'off',
        spellcheck: false,
      }),
      h(
        'label',
        {
          className: 'alg-check',
          title: loggedIn ? '' : 'Inicia sesión para compartir con la comunidad',
        },
        share,
        'Compartir con la comunidad',
      ),
      button('Añadir', { type: 'submit', className: 'primary', disabled: this.busy }),
    );
  }

  // ---------- Acciones ----------

  private say(text: string, error = false): void {
    this.message = { text, error };
    this.highlight = null;
  }

  private async onClick(e: Event): Promise<void> {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    const c = this.current;
    if (!btn || !c || this.busy) return;
    const prefs = this.host.prefs();
    const { action, alg } = btn.dataset;
    switch (action) {
      case 'close':
        this.dialog.close();
        return;
      case 'build':
        this.builder.open(c, alg ?? '');
        return;
      case 'rate': {
        const level = btn.dataset.level as Knowledge;
        setKnowledge(prefs, c.id, knowledgeOf(prefs, c.id) === level ? null : level);
        this.host.save();
        break;
      }
      case 'favorite':
        // Un algoritmo de la comunidad pasa a "mis algoritmos" para tenerlo sin conexión
        if (btn.dataset.source === 'community' && alg) {
          prefs.custom[c.id] = [...new Set([...(prefs.custom[c.id] ?? []), alg])];
        }
        prefs.favorites[c.id] = alg!;
        this.host.save();
        break;
      case 'delete-mine': {
        if (!alg || !confirm(`¿Quitar "${alg}" de tus algoritmos?`)) return;
        const left = (prefs.custom[c.id] ?? []).filter((a) => a !== alg);
        if (left.length) prefs.custom[c.id] = left;
        else delete prefs.custom[c.id];
        if (prefs.favorites[c.id] === alg) delete prefs.favorites[c.id];
        this.host.save();
        break;
      }
      case 'stars':
        if (!this.host.community.loggedIn) return this.host.requestLogin();
        await this.withServer(async () => {
          const key = btn.dataset.key!;
          const current = this.community.status === 'ok' ? this.community.data.ratings[key] : null;
          const stars = Number(btn.dataset.stars);
          const rating = await this.host.community.rate(
            c.id,
            alg!,
            current?.mine === stars ? 0 : stars,
          );
          if (this.community.status === 'ok') this.community.data.ratings[key] = rating;
        });
        break;
      case 'share':
        if (!this.host.community.loggedIn) return this.host.requestLogin();
        await this.withServer(async () => {
          await this.host.community.publish(c.id, alg!);
          this.say('✔ Compartido con la comunidad.');
          await this.loadCommunity();
        });
        break;
      case 'unshare':
        if (!confirm('¿Dejar de compartir este algoritmo? Se borrarán también sus votos.')) return;
        await this.withServer(async () => {
          await this.host.community.remove(Number(btn.dataset.id));
          this.say('Ya no está compartido (sigue en tus algoritmos).');
          await this.loadCommunity();
        });
        break;
      default:
        return;
    }
    this.render();
  }

  private onChange(e: Event): void {
    const input = e.target as HTMLInputElement;
    const c = this.current;
    if (!c) return;
    if (input.name === 'detail-practice') {
      const prefs = this.host.prefs();
      prefs.selected = input.checked
        ? [...new Set([...prefs.selected, c.id])]
        : prefs.selected.filter((id) => id !== c.id);
      this.host.save();
    } else if (input.name === 'detail-share') {
      this.shareDraft = input.checked;
    }
  }

  private async addAlg(): Promise<void> {
    const c = this.current;
    if (!c || this.busy) return;
    const prefs = this.host.prefs();
    const alg = cleanAlg(this.draft);
    // Si ya está en la comunidad, no hace falta duplicarlo: basta con usarlo
    const published =
      this.community.status === 'ok'
        ? this.community.data.algs.find((a) => a.key === algKey(alg))
        : undefined;
    const error = published ? null : validateAlg(c, alg, prefs, { allowRewrite: true });
    if (error) {
      this.say(error, true);
      this.highlight = equivalentAlg(c, alg, prefs);
      this.render();
      return;
    }
    const twin = published ? null : equivalentAlg(c, alg, prefs);
    prefs.custom[c.id] = [...new Set([...(prefs.custom[c.id] ?? []), alg])];
    prefs.favorites[c.id] = alg;
    this.host.save();
    this.draft = '';
    this.say(
      published
        ? `Ya lo había compartido ${published.author}: lo añadí a tus algoritmos como favorito.`
        : twin
          ? `✔ Añadido como favorito con tu forma de escribirlo (hace los mismos giros que "${twin}", por eso no se comparte aparte).`
          : '✔ Añadido a tus algoritmos como favorito.',
    );
    this.highlight = twin;
    if (!published && !twin && this.shareDraft && this.host.community.loggedIn) {
      await this.withServer(async () => {
        await this.host.community.publish(c.id, alg);
        this.say('✔ Añadido como favorito y compartido con la comunidad.');
        await this.loadCommunity();
      });
    }
    this.render();
  }

  /** Repetición en 3D de un algoritmo de cualquier caso (también desde la lista o la práctica). */
  replay(c: AlgCase, alg: string): void {
    this.builder.open(c, alg, true);
  }

  /** Si el clic fue en un botón ▶ 3D, abre la repetición. */
  private onReplayClick(e: Event): boolean {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-replay]');
    if (!btn || !this.current) return false;
    this.replay(this.current, btn.dataset.alg ?? '');
    return true;
  }

  /** Guarda lo creado en el constructor 3D como algoritmo propio y favorito. */
  private saveBuilt(c: AlgCase, alg: string): void {
    const prefs = this.host.prefs();
    const clean = cleanAlg(alg);
    prefs.custom[c.id] = [...new Set([...(prefs.custom[c.id] ?? []), clean])];
    prefs.favorites[c.id] = clean;
    this.host.save();
    this.say('✔ Guardado desde el cubo 3D en tus algoritmos como favorito.');
    // Si la ficha no está abierta (se guardó desde la lista o la práctica), refrescar la lista
    if (this.current) this.render();
    else this.host.changed();
  }

  /** Ejecuta una acción contra el servidor mostrando sus errores. */
  private async withServer(task: () => Promise<void>): Promise<void> {
    this.busy = true;
    try {
      await task();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        this.say('Tu sesión caducó: vuelve a iniciar sesión.', true);
      } else {
        this.say(
          err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.',
          true,
        );
      }
    } finally {
      this.busy = false;
    }
  }
}
