import { formatStat } from '../format';
import { computeStats } from '../stats/averages';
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

/** Estadísticas destacadas como tarjetas; el resto va en la tabla compacta. */
const TILES = new Set(['single', 'ao5', 'ao12']);

export function renderStats(container: HTMLElement, solves: readonly Solve[]): void {
  const stats = computeStats(solves);

  const tiles = el('div', undefined, 'tiles');
  const table = el('table');
  const head = el('tr');
  head.append(el('th'), el('th', 'actual'), el('th', 'mejor'));
  table.append(head);

  for (const row of stats.rows) {
    if (TILES.has(row.label)) {
      const tile = el('div', undefined, 'tile');
      const best = el('span', 'mejor ', 'tile-best');
      best.append(el('b', formatStat(row.best)));
      tile.append(
        el('span', row.label, 'tile-label'),
        el('span', formatStat(row.current), 'tile-value'),
        best,
      );
      tiles.append(tile);
    } else {
      const tr = el('tr');
      tr.append(
        el('td', row.label),
        el('td', formatStat(row.current)),
        el('td', formatStat(row.best)),
      );
      table.append(tr);
    }
  }

  const summary = el('dl', undefined, 'summary');
  const item = (label: string, value: string) => {
    const div = el('div');
    div.append(el('dt', label), el('dd', value));
    summary.append(div);
  };
  item('solves', `${stats.solved}/${stats.count}`);
  item('media', formatStat(stats.mean));
  item('mediana', formatStat(stats.median));
  item('desv. σ', formatStat(stats.stdDev));
  item('peor', formatStat(stats.worst));
  item('+2 / DNF', `${stats.plus2Count} / ${stats.dnfCount}`);

  container.replaceChildren(tiles, table, summary);
}
