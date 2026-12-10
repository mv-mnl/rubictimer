import { formatMs } from '../format';
import { inspectionLabel, inspectionWarning } from '../timer/inspection';
import type { Timer } from '../timer/timer';

// En teléfonos (pantalla táctil sin ratón) se usa la pantalla en vez de la barra espaciadora
const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const HOLD_HINT = isTouch
  ? 'Mantén pulsada la pantalla'
  : 'Mantén pulsada la barra espaciadora';

export type Tone =
  'idle' | 'holding' | 'ready' | 'running' | 'paused' | 'inspecting' | 'warning' | 'danger';

export interface TimerView {
  text: string;
  tone: Tone;
  hint: string;
}

function inspectionTone(elapsedMs: number): Tone {
  const warning = inspectionWarning(elapsedMs);
  if (warning === '12s') return 'danger';
  if (warning === '8s') return 'warning';
  return 'inspecting';
}

/**
 * Calcula qué mostrar en el timer (sin tocar el DOM).
 * `restText` es lo que se ve en reposo, normalmente el último solve formateado.
 */
export function timerView(timer: Timer, now: number, restText: string): TimerView {
  const insp = timer.inspectionElapsed(now);
  switch (timer.state) {
    case 'running':
      if (timer.isPaused(now)) {
        return { text: formatMs(timer.elapsed(now)), tone: 'paused', hint: 'Pausa…' };
      }
      return { text: formatMs(timer.elapsed(now)), tone: 'running', hint: '' };
    case 'holding':
      return { text: insp === null ? '0.00' : inspectionLabel(insp), tone: 'holding', hint: '' };
    case 'ready':
      return { text: insp === null ? '0.00' : inspectionLabel(insp), tone: 'ready', hint: '' };
    case 'inspecting': {
      const ms = insp ?? 0;
      const warning = inspectionWarning(ms);
      const hint = warning === '12s' ? '¡12 segundos!' : warning === '8s' ? '¡8 segundos!' : '';
      return { text: inspectionLabel(ms), tone: inspectionTone(ms), hint };
    }
    default:
      return {
        text: restText,
        tone: 'idle',
        hint: timer.inspection
          ? isTouch
            ? 'Toca la pantalla para empezar la inspección'
            : 'Pulsa espacio para empezar la inspección'
          : HOLD_HINT,
      };
  }
}

export function renderTimer(timeEl: HTMLElement, hintEl: HTMLElement, view: TimerView): void {
  if (timeEl.textContent !== view.text) timeEl.textContent = view.text;
  if (timeEl.dataset.tone !== view.tone) timeEl.dataset.tone = view.tone;
  if (hintEl.textContent !== view.hint) hintEl.textContent = view.hint;
}

export function renderScramble(el: HTMLElement, scramble: string): void {
  el.textContent = scramble;
}

export interface PhasePart {
  name: string;
  /** Duración de la fase, o `null` si aún no se ha cerrado. */
  durationMs: number | null;
  /** Fase en curso. */
  current: boolean;
  /** Diferencia con tu media en esa fase (negativo = más rápido), si se conoce. */
  deltaMs: number | null;
}

/**
 * Partes de la línea de fases. `splits` son tiempos acumulados de las fases cerradas.
 * Con `running`, la primera fase sin cerrar se marca como la actual.
 * `means` (media por fase) permite mostrar la diferencia de cada fase cerrada.
 */
export function phaseParts(
  phases: readonly string[],
  splits: readonly number[],
  running: boolean,
  means: readonly (number | null)[] = [],
): PhasePart[] {
  return phases.map((name, i) => {
    const end = splits[i];
    const start = i === 0 ? 0 : (splits[i - 1] ?? 0);
    const durationMs = end === undefined ? null : end - start;
    const mean = means[i] ?? null;
    return {
      name,
      durationMs,
      current: running && i === splits.length,
      deltaMs: durationMs === null || mean === null ? null : durationMs - mean,
    };
  });
}

/** `+1.23` / `−0.45` para las diferencias por fase. */
export function formatDelta(ms: number): string {
  return `${ms < 0 ? '−' : '+'}${formatMs(Math.abs(ms))}`;
}

/** Render de la línea de fases; solo toca el DOM si cambió. */
export function renderPhaseLine(el: HTMLElement, parts: readonly PhasePart[] | null): void {
  const key = parts
    ? parts
        .map((p) => `${p.name}:${p.durationMs ?? ''}:${p.current ? 1 : 0}:${p.deltaMs ?? ''}`)
        .join('|')
    : '';
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  if (!parts) {
    el.replaceChildren();
    return;
  }
  const nodes: Node[] = [];
  parts.forEach((p, i) => {
    if (i > 0) nodes.push(document.createTextNode(p.durationMs === null ? ' → ' : ' · '));
    const span = document.createElement('span');
    if (p.current) span.className = 'next';
    span.append(`${p.name} `);
    if (p.durationMs !== null) {
      const b = document.createElement('b');
      b.textContent = formatMs(p.durationMs);
      span.append(b);
      // Solo diferencias apreciables (≥ 0.05 s); el signo y la flecha no dependen del color
      if (p.deltaMs !== null && Math.abs(p.deltaMs) >= 50) {
        const d = document.createElement('small');
        d.className = p.deltaMs < 0 ? 'delta faster' : 'delta slower';
        d.textContent = ` ${p.deltaMs < 0 ? '▼' : '▲'}${formatDelta(p.deltaMs)}`;
        d.title = 'Diferencia con tu media en esta fase';
        span.append(d);
      }
    } else if (p.current) {
      span.append('…');
    }
    nodes.push(span);
  });
  el.replaceChildren(...nodes);
}
