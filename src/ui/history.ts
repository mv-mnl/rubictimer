import { formatMs, formatSolve, formatStat } from '../format';
import { getMethod } from '../practice/methods';
import { rollingAverages } from '../stats/averages';
import { phaseDurations } from '../stats/phases';
import type { Penalty, Solve } from '../types';

export interface HistoryHandlers {
  onPenalty: (id: string, penalty: Penalty) => void;
  onDelete: (id: string) => void;
}

function button(label: string, title: string, onClick: () => void, active = false): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  if (active) b.classList.add('active');
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    b.blur(); // que la barra espaciadora no vuelva a "pulsar" el botón
    onClick();
  });
  return b;
}

function cell(text: string, className?: string): HTMLTableCellElement {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

/** Lista de solves, el más reciente primero, con ao5/ao12 acumuladas. */
export function renderHistory(
  tbody: HTMLElement,
  solves: readonly Solve[],
  handlers: HistoryHandlers,
): void {
  const ao5 = rollingAverages(solves, 5);
  const ao12 = rollingAverages(solves, 12);
  const fragment = document.createDocumentFragment();

  for (let i = solves.length - 1; i >= 0; i--) {
    const solve = solves[i]!;
    const tr = document.createElement('tr');
    const method = getMethod(solve.method);
    const phaseInfo =
      method && solve.splits
        ? '\n' +
          phaseDurations(solve.splits)
            .map((d, j) => `${method.phases[j] ?? `Fase ${j + 1}`} ${formatMs(d)}`)
            .join(' · ')
        : '';
    tr.title = `${solve.scramble}\n${new Date(solve.date).toLocaleString()}${phaseInfo}`;

    const actions = document.createElement('td');
    actions.className = 'row-actions';
    const toggle = (p: Penalty) => handlers.onPenalty(solve.id, solve.penalty === p ? 'none' : p);
    actions.append(
      button('+2', 'Marcar +2', () => toggle('+2'), solve.penalty === '+2'),
      button('DNF', 'Marcar DNF', () => toggle('DNF'), solve.penalty === 'DNF'),
      button('✕', 'Borrar', () => handlers.onDelete(solve.id)),
    );

    const timeCell = cell(formatSolve(solve), 'time-cell');
    if (method && solve.splits) {
      // Reparto de fases de este solve, como mini barra bajo el tiempo
      const bar = document.createElement('span');
      bar.className = 'mini-phases';
      const total = solve.splits.at(-1) ?? 0;
      phaseDurations(solve.splits).forEach((d, j) => {
        const seg = document.createElement('span');
        seg.dataset.phase = String(j + 1);
        seg.style.width = `${total > 0 ? (d / total) * 100 : 0}%`;
        bar.append(seg);
      });
      timeCell.append(bar);
    }

    tr.append(
      cell(String(i + 1)),
      timeCell,
      cell(formatStat(ao5[i] ?? null)),
      cell(formatStat(ao12[i] ?? null)),
      actions,
    );
    fragment.append(tr);
  }

  if (solves.length === 0) {
    const tr = document.createElement('tr');
    const td = cell('Aún no hay solves en esta sesión', 'empty');
    td.colSpan = 5;
    tr.append(td);
    fragment.append(tr);
  }

  tbody.replaceChildren(fragment);
}
