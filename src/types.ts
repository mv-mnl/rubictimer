export type Penalty = 'none' | '+2' | 'DNF';

export interface Solve {
  id: string;
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  event: string;
  date: number; // timestamp
  /** Práctica por fases: tiempo acumulado (ms) al terminar cada fase; el último = timeMs. */
  splits?: number[];
  /** Práctica por fases: id del método usado (ver `practice/methods.ts`). */
  method?: string;
}
