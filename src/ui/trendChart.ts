import { formatMs, formatStat } from '../format';
import { niceTicks, trendSeries, type TrendPoint } from '../stats/trend';
import type { Solve } from '../types';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Geometría del lienzo (unidades del viewBox; el SVG escala al ancho del panel)
const W = 340;
const H = 150;
const PAD = { top: 10, right: 34, bottom: 18, left: 38 };

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** Path de una línea que se corta en los huecos (`null`). */
function linePath(points: readonly TrendPoint[], key: 'ao5' | 'ao12', x: XY, y: XY): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    const v = p[key];
    if (v === null) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  }
  return d;
}

type XY = (v: number) => number;

function legendItem(label: string, className: string): HTMLElement {
  const span = document.createElement('span');
  span.className = `key ${className}`;
  span.textContent = label;
  return span;
}

/** Gráfica de evolución de la sesión: singles (puntos), ao5 y ao12 (líneas). */
export function renderTrend(container: HTMLElement, solves: readonly Solve[]): void {
  const points = trendSeries(solves);
  const title = document.createElement('header');
  title.className = 'panel-head';
  const h3 = document.createElement('h3');
  h3.textContent = 'Evolución';
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent =
    solves.length > points.length ? `últimos ${points.length}` : `${points.length} solves`;
  title.append(h3, badge);

  const values = points.flatMap((p) => [p.time, p.ao5, p.ao12]).filter((v) => v !== null);
  if (points.length < 2 || values.length < 2) {
    const empty = document.createElement('p');
    empty.className = 'chart-empty';
    empty.textContent = 'Haz al menos 2 solves para ver tu evolución.';
    container.replaceChildren(title, empty);
    return;
  }

  const { ticks, lo, hi } = niceTicks(Math.min(...values), Math.max(...values));
  const first = points[0]!.n;
  const last = points.at(-1)!.n;
  const x: XY = (n) => PAD.left + ((n - first) / (last - first)) * (W - PAD.left - PAD.right);
  const y: XY = (v) => PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'img' });
  root.setAttribute('aria-label', 'Evolución de tiempos, ao5 y ao12 en la sesión');

  // Rejilla y eje Y (recesivos)
  for (const t of ticks) {
    root.append(
      svg('line', { x1: PAD.left, x2: W - PAD.right, y1: y(t), y2: y(t), class: 'grid' }),
    );
    const label = svg('text', {
      x: PAD.left - 6,
      y: y(t) + 3.5,
      class: 'axis',
      'text-anchor': 'end',
    });
    label.textContent = String(Math.round(t / 1000));
    root.append(label);
  }
  for (const n of [first, last]) {
    const label = svg('text', {
      x: x(n),
      y: H - 4,
      class: 'axis',
      'text-anchor': n === first ? 'start' : 'end',
    });
    label.textContent = `#${n}`;
    root.append(label);
  }

  // Singles: puntos; DNF como "×" pegado arriba
  const best = Math.min(...points.map((p) => p.time ?? Infinity));
  for (const p of points) {
    if (p.time === null) {
      const dnf = svg('text', { x: x(p.n), y: PAD.top + 4, class: 'dnf', 'text-anchor': 'middle' });
      dnf.textContent = '×';
      root.append(dnf);
    } else {
      root.append(svg('circle', { cx: x(p.n), cy: y(p.time), r: 2.2, class: 'single' }));
    }
  }

  // Medias móviles con etiqueta directa al final
  const labels: { key: string; lx: number; ly: number }[] = [];
  for (const key of ['ao12', 'ao5'] as const) {
    const d = linePath(points, key, x, y);
    if (!d) continue;
    root.append(svg('path', { d, class: `line ${key}` }));
    const tail = [...points].reverse().find((p) => p[key] !== null);
    if (tail) labels.push({ key, lx: x(tail.n) + 5, ly: y(tail[key]!) + 3.5 });
  }
  // Si las dos etiquetas quedan casi a la misma altura, separarlas
  const [a, b] = labels;
  if (a && b && Math.abs(a.ly - b.ly) < 10) {
    const mid = (a.ly + b.ly) / 2;
    const [upper, lower] = a.ly <= b.ly ? [a, b] : [b, a];
    upper.ly = mid - 5;
    lower.ly = mid + 5;
  }
  for (const { key, lx, ly } of labels) {
    const label = svg('text', { x: lx, y: ly, class: 'direct' });
    label.textContent = key;
    root.append(label);
  }

  // Mejor single, marcado con un anillo
  const pb = points.find((p) => p.time === best);
  if (pb && pb.time !== null) {
    root.append(svg('circle', { cx: x(pb.n), cy: y(pb.time), r: 4.5, class: 'pb' }));
  }

  // Capa de hover: línea guía + tooltip con el solve más cercano
  const guide = svg('line', {
    y1: PAD.top,
    y2: H - PAD.bottom,
    class: 'guide',
    visibility: 'hidden',
  });
  const hit = svg('rect', {
    x: PAD.left,
    y: 0,
    width: W - PAD.left - PAD.right,
    height: H,
    class: 'hit',
  });
  root.append(guide, hit);

  const wrap = document.createElement('div');
  wrap.className = 'trend-wrap';
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  wrap.append(root, tip);

  hit.addEventListener('pointermove', (e) => {
    const box = root.getBoundingClientRect();
    const vx = ((e.clientX - box.left) / box.width) * W;
    const n = Math.round(first + ((vx - PAD.left) / (W - PAD.left - PAD.right)) * (last - first));
    const p = points.find((q) => q.n === Math.min(last, Math.max(first, n)));
    if (!p) return;
    guide.setAttribute('x1', String(x(p.n)));
    guide.setAttribute('x2', String(x(p.n)));
    guide.setAttribute('visibility', 'visible');
    tip.replaceChildren();
    const head = document.createElement('b');
    head.textContent = `#${p.n}  ${p.time === null ? 'DNF' : formatMs(p.time)}`;
    const body = document.createElement('span');
    body.textContent = `ao5 ${formatStat(p.ao5)} · ao12 ${formatStat(p.ao12)}`;
    tip.append(head, body);
    tip.hidden = false;
    const px = (x(p.n) / W) * box.width;
    tip.style.left = `${Math.min(Math.max(px, 70), box.width - 70)}px`;
  });
  hit.addEventListener('pointerleave', () => {
    guide.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });

  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  legend.append(
    legendItem('single', 'k-single'),
    legendItem('ao5', 'k-ao5'),
    legendItem('ao12', 'k-ao12'),
    legendItem('mejor', 'k-pb'),
  );

  container.replaceChildren(title, wrap, legend);
}
