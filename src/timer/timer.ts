import type { Penalty } from '../types';
import { inspectionPenalty } from './inspection';

/**
 * Estados del timer:
 * idle → (inspecting) → holding → ready → running → stopped
 */
export type TimerState = 'idle' | 'inspecting' | 'holding' | 'ready' | 'running' | 'stopped';

export interface TimerOptions {
  /** Tiempo que hay que mantener pulsado para pasar a "listo". */
  holdMs?: number;
  /** Inspección WCA de 15 s antes de cada solve. */
  inspection?: boolean;
  /** Número de fases del solve (práctica por fases). Cada pulsación cierra una fase. */
  phases?: number;
  /**
   * Práctica por fases: pausa (ms) tras cerrar cada fase que no cuenta en el tiempo,
   * para llevar la mano a la tecla y volver al cubo. Durante la pausa se ignoran las pulsaciones.
   */
  phasePauseMs?: number;
}

export interface TimerResult {
  timeMs: number;
  penalty: Penalty;
  /** Tiempos acumulados al final de cada fase (solo si phases > 1). */
  splits?: number[];
}

/**
 * Máquina de estados del timer, sin dependencias del DOM.
 * Todos los métodos reciben `now` (ms, p. ej. de `performance.now()`) para poder testearla.
 */
export class Timer {
  holdMs: number;
  inspection: boolean;
  phases: number;
  phasePauseMs: number;

  private _splits: number[] = [];
  private _state: TimerState = 'idle';
  private restState: 'idle' | 'stopped' = 'idle';
  private holdStart = 0;
  private startTime = 0;
  private inspectionStart: number | null = null;
  private solvePenalty: Penalty = 'none';
  private lastTimeMs = 0;
  /** Fin de la pausa entre fases en curso (en `now`), o 0 si no hay. */
  private pauseUntil = 0;
  /** Ignorar el próximo release (la tecla que detuvo el timer). */
  private ignoreRelease = false;
  /** Con inspección: se pulsó en reposo y el release iniciará la inspección. */
  private pendingInspection = false;

  constructor(options: TimerOptions = {}) {
    this.holdMs = options.holdMs ?? 300;
    this.inspection = options.inspection ?? false;
    this.phases = Math.max(1, options.phases ?? 1);
    this.phasePauseMs = Math.max(0, options.phasePauseMs ?? 0);
  }

  get state(): TimerState {
    return this._state;
  }

  /** Tiempos acumulados de las fases ya cerradas en el solve actual (o el último). */
  get splits(): readonly number[] {
    return this._splits;
  }

  /** Tecla/pantalla pulsada. Devuelve el resultado si esta pulsación detuvo el timer. */
  press(now: number): TimerResult | null {
    if (this._state === 'running') {
      this.ignoreRelease = true;
      if (this.isPaused(now)) return null; // pulsación durante la pausa entre fases
      const timeMs = Math.round(now - this.startTime);
      if (this.phases > 1) {
        this._splits.push(timeMs);
        if (this._splits.length < this.phases) {
          // Fase cerrada, sigue corriendo; la pausa se descuenta moviendo el inicio
          this.pauseUntil = now + this.phasePauseMs;
          this.startTime += this.phasePauseMs;
          return null;
        }
      }
      this.lastTimeMs = timeMs;
      this._state = 'stopped';
      this.restState = 'stopped';
      const result: TimerResult = { timeMs, penalty: this.solvePenalty };
      if (this.phases > 1) result.splits = [...this._splits];
      return result;
    }

    this.ignoreRelease = false;

    if (this._state === 'idle' || this._state === 'stopped') {
      if (this.inspection) {
        this.pendingInspection = true;
        return null;
      }
      this.startHolding(now);
    } else if (this._state === 'inspecting') {
      this.startHolding(now);
    }
    return null;
  }

  private startHolding(now: number): void {
    this.holdStart = now;
    this._state = 'holding';
  }

  /** Avanza el estado con el paso del tiempo (holding → ready). Llamar en cada frame. */
  update(now: number): TimerState {
    if (this._state === 'holding' && now - this.holdStart >= this.holdMs) {
      this._state = 'ready';
    }
    return this._state;
  }

  /** Tecla/pantalla soltada. */
  release(now: number): void {
    if (this.ignoreRelease) {
      this.ignoreRelease = false;
      return;
    }

    if (this.pendingInspection) {
      this.pendingInspection = false;
      this.inspectionStart = now;
      this._state = 'inspecting';
      return;
    }

    this.update(now);

    if (this._state === 'ready') {
      this.solvePenalty =
        this.inspectionStart === null ? 'none' : inspectionPenalty(now - this.inspectionStart);
      this.inspectionStart = null;
      this._splits = [];
      this.pauseUntil = 0;
      this.startTime = now;
      this._state = 'running';
    } else if (this._state === 'holding') {
      // Soltó antes de tiempo: vuelve a donde estaba
      this._state = this.inspectionStart === null ? this.restState : 'inspecting';
    }
  }

  /** Cancela la inspección o el hold en curso (p. ej. con Escape). No afecta un solve en marcha. */
  cancel(): void {
    if (this._state === 'running') return;
    this.inspectionStart = null;
    this.pendingInspection = false;
    this.ignoreRelease = false;
    this._state = this.restState;
  }

  /** Tiempo del solve en curso, o el último tiempo si está detenido. */
  elapsed(now: number): number {
    if (this._state === 'running') {
      // En pausa el reloj se queda congelado en el último split
      if (this.isPaused(now)) return this._splits.at(-1) ?? 0;
      return now - this.startTime;
    }
    return this.lastTimeMs;
  }

  /** Hay una pausa entre fases en curso. */
  isPaused(now: number): boolean {
    return this._state === 'running' && now < this.pauseUntil;
  }

  /** Tiempo de inspección transcurrido, o `null` si no hay inspección en curso. */
  inspectionElapsed(now: number): number | null {
    return this.inspectionStart === null ? null : now - this.inspectionStart;
  }
}
