import { formatStat } from '../format';
import type { PracticeMethod } from '../practice/methods';
import {
  analyzePhases,
  MIN_SOLVES_FOR_ADVICE,
  RECENT_WINDOW,
  type PhaseStat,
} from '../stats/phases';
import type { Solve } from '../types';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const pct = (v: number | null): string => (v === null ? '—' : `${Math.round(v * 100)}%`);

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Mini gráfica de la fase en los últimos solves (abajo = más rápido). */
function sparkline(values: readonly number[]): SVGSVGElement {
  const w = 64;
  const h = 18;
  const root = document.createElementNS(SVG_NS, 'svg');
  root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.setAttribute('class', 'spark');
  root.setAttribute('aria-hidden', 'true');
  const recent = values.slice(-20);
  if (recent.length < 2) return root;
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const span = max - min || 1;
  const pts = recent.map((v, i) => [
    2 + (i / (recent.length - 1)) * (w - 4),
    2 + ((v - min) / span) * (h - 4),
  ]);
  const line = document.createElementNS(SVG_NS, 'polyline');
  line.setAttribute(
    'points',
    pts.map(([px, py]) => `${px!.toFixed(1)},${py!.toFixed(1)}`).join(' '),
  );
  const [lx, ly] = pts.at(-1)!;
  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', lx!.toFixed(1));
  dot.setAttribute('cy', ly!.toFixed(1));
  dot.setAttribute('r', '2');
  root.append(line, dot);
  return root;
}

/** Tarjeta de una fase: nombre, media, barra (tu reparto vs. típico) y detalle. */
function phaseCard(p: PhaseStat, index: number, scale: number, focus: boolean): HTMLElement {
  const li = el('li', undefined, focus ? 'phase focus' : 'phase');
  li.dataset.phase = String(index + 1);

  const top = el('div', undefined, 'phase-top');
  top.append(el('span', undefined, 'dot'), el('span', p.name, 'name'));
  if (focus) top.append(el('span', 'practica', 'focus-tag'));
  const spark = el('span', undefined, 'spark-wrap');
  spark.title = 'Tendencia de la fase (últimos 20; abajo = más rápido)';
  spark.append(sparkline(p.history));
  top.append(spark);
  const mean = el('span', formatStat(p.mean), 'mean');
  mean.title = 'Media de la fase';
  top.append(mean);

  const track = el('div', undefined, 'track');
  const fill = el('span', undefined, 'fill');
  fill.style.width = `${((p.share ?? 0) / scale) * 100}%`;
  const ref = el('span', undefined, 'ref');
  ref.style.left = `${(p.reference / scale) * 100}%`;
  ref.title = `Típico: ${pct(p.reference)}`;
  track.append(fill, ref);

  const meta = el('div', undefined, 'phase-meta');
  const stat = (label: string, value: string, title: string) => {
    const span = el('span', `${label} `);
    span.title = title;
    span.append(el('b', value));
    meta.append(span);
  };
  stat('últ.', formatStat(p.last), 'Último solve');
  stat('mejor', formatStat(p.best), 'Mejor tiempo de la fase');
  stat('ao5', formatStat(p.recent), `Media de los últimos ${RECENT_WINDOW}`);
  stat('σ', formatStat(p.stdDev), 'Desviación: cuanto más baja, más consistente');
  const share = el('span', undefined, 'share');
  share.title = `Tu reparto: ${pct(p.share)} del tiempo · típico: ${pct(p.reference)}`;
  share.append(el('b', pct(p.share)), ` / ${pct(p.reference)}`);
  meta.append(share);

  li.append(top, track, meta);
  return li;
}

/** Panel de práctica por fases: tarjeta por fase, reparto del tiempo y recomendación. */
export function renderPractice(
  container: HTMLElement,
  solves: readonly Solve[],
  method: PracticeMethod | undefined,
): void {
  container.hidden = !method;
  if (!method) {
    container.replaceChildren();
    return;
  }

  const analysis = analyzePhases(solves, method);

  const head = el('header', undefined, 'panel-head');
  head.append(
    el('h3', `Fases · ${method.name}`),
    el('span', `${analysis.count} ${analysis.count === 1 ? 'solve' : 'solves'}`, 'badge'),
  );

  // Escala común para que las barras sean comparables entre fases
  const maxShare = Math.max(...analysis.phases.map((p) => Math.max(p.share ?? 0, p.reference)));
  const scale = Math.min(1, maxShare * 1.15);
  const list = el('ul', undefined, 'phase-list');
  for (const [i, p] of analysis.phases.entries()) {
    list.append(phaseCard(p, i, scale, analysis.focus?.index === i));
  }

  const legend = el('div', undefined, 'legend');
  legend.append(el('span', 'tu reparto', 'legend-fill'), el('span', 'típico', 'legend-ref'));

  const nodes: Node[] = [head, list, legend];

  if (analysis.sumOfBest !== null) {
    const meanTotal = analysis.phases.reduce((sum, p) => sum + (p.mean ?? 0), 0);
    const totals = el('dl', undefined, 'totals');
    const item = (label: string, value: string, title: string) => {
      const div = el('div');
      div.title = title;
      div.append(el('dt', label), el('dd', value));
      totals.append(div);
    };
    item('media por fases', formatStat(meanTotal), 'Suma de las medias de cada fase');
    item(
      'suma de mejores',
      formatStat(analysis.sumOfBest),
      'Tu solve ideal: la suma de tu mejor tiempo en cada fase',
    );
    item(
      'margen',
      formatStat(meanTotal - analysis.sumOfBest),
      'Lo que separa tu media de tu solve ideal',
    );
    nodes.push(totals);
  }

  if (analysis.count < MIN_SOLVES_FOR_ADVICE) {
    const box = el('div', undefined, 'intro');
    const how = el('p');
    how.append(
      'Pulsa ',
      el('kbd', 'cualquier tecla'),
      ' al terminar cada fase; la última detiene el timer.',
    );
    const progress = el('div', undefined, 'progress');
    for (let i = 0; i < MIN_SOLVES_FOR_ADVICE; i++) {
      progress.append(el('span', undefined, i < analysis.count ? 'on' : undefined));
    }
    const left = MIN_SOLVES_FOR_ADVICE - analysis.count;
    progress.append(
      el('small', `${left} ${left === 1 ? 'solve' : 'solves'} más para tu recomendación`),
    );
    box.append(how, progress);
    nodes.push(box);
  } else if (analysis.focus) {
    const f = analysis.focus;
    const advice = el('div', undefined, 'advice');
    advice.append(
      el('strong', `Practica ${f.name}`),
      el(
        'p',
        `Ocupa ${Math.round(f.excessShare * 100)} puntos más de lo típico ` +
          `(≈ ${formatStat(f.excessMs)} s por solve).`,
        'advice-why',
      ),
      el('p', f.tip),
    );
    nodes.push(advice);
  } else {
    const advice = el('div', undefined, 'advice ok');
    advice.append(
      el('strong', 'Fases equilibradas'),
      el(
        'p',
        'Para bajar tiempos, trabaja la fase menos consistente (pasa el ratón sobre cada una) ' +
          'o el lookahead general.',
      ),
    );
    nodes.push(advice);
  }

  container.replaceChildren(...nodes);
}
