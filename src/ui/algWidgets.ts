/** Piezas de interfaz compartidas por la lista de algoritmos y la ficha de un caso. */
import type { AlgCase } from '../algorithms/cfop';
import {
  KNOWLEDGE_LABEL,
  KNOWLEDGE_LEVELS,
  type Knowledge,
  type KnowledgeFilter,
} from '../algorithms/trainer';
import { renderCaseDiagram } from './algDiagram';

/** Diagramas ya dibujados (son caros de generar y no cambian). */
const diagramCache = new Map<string, SVGSVGElement>();

export function diagram(c: AlgCase): SVGSVGElement {
  let svg = diagramCache.get(c.id);
  if (!svg) {
    svg = renderCaseDiagram(c.set, c.algs[0]!);
    diagramCache.set(c.id, svg);
  }
  return svg;
}

export function caseTitle(c: AlgCase): string {
  return c.set === 'pll' ? `${c.name}-perm` : `${c.set.toUpperCase()} ${c.name}`;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { dataset, ...rest } = props;
  Object.assign(el, rest);
  if (dataset) Object.assign(el.dataset, dataset);
  el.append(...children);
  return el;
}

export function button(
  text: string,
  props: Partial<HTMLButtonElement> = {},
  dataset?: Record<string, string>,
) {
  return h('button', { type: 'button', textContent: text, ...props, dataset });
}

/** Botón ▶ que abre la repetición en 3D de `alg` (lo atiende `AlgorithmsView`/`CaseDetail`). */
export function replayButton(caseId: string, alg: string, label = '▶ 3D'): HTMLButtonElement {
  return button(
    label,
    { className: 'link-btn replay-btn', title: 'Ver la repetición en el cubo 3D' },
    { replay: caseId, alg },
  );
}

export const LEVEL_ICON: Record<Knowledge, string> = { good: '🟢', medium: '🟡', bad: '🔴' };

/** Botones Bien / Medio / Mal de un caso. `keys` muestra los atajos 1-2-3. */
export function ratingButtons(caseId: string, current: KnowledgeFilter, keys = false): HTMLElement {
  return h(
    'div',
    { className: 'rating', role: 'group', ariaLabel: '¿Cuánto lo sabes?' },
    ...KNOWLEDGE_LEVELS.map((level, i) =>
      button(
        `${LEVEL_ICON[level]} ${KNOWLEDGE_LABEL[level]}${keys ? ` (${i + 1})` : ''}`,
        {
          className: `rate level-${level}${current === level ? ' active' : ''}`,
          title:
            current === level && !keys
              ? 'Pulsa otra vez para quitar la puntuación'
              : `Marcar como "${KNOWLEDGE_LABEL[level]}"`,
        },
        { action: 'rate', case: caseId, level },
      ),
    ),
  );
}
