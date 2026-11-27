import type { Rng } from './faceTurn';
import { scramble2x2 } from './scramble2x2';
import { scramble3x3 } from './scramble3x3';
import { scramble4x4 } from './scramble4x4';
import { scramblePyraminx } from './pyraminx';

export interface ScrambleEvent {
  /** Id de evento WCA. */
  id: string;
  name: string;
  generate: (rng?: Rng) => string;
  /** Tamaño N si es un cubo NxN (para dibujar el estado tras el scramble). */
  cubeSize?: number;
}

export const EVENTS: readonly ScrambleEvent[] = [
  { id: '333', name: '3x3', generate: scramble3x3, cubeSize: 3 },
  { id: '222', name: '2x2', generate: scramble2x2, cubeSize: 2 },
  { id: '444', name: '4x4', generate: scramble4x4, cubeSize: 4 },
  { id: 'pyram', name: 'Pyraminx', generate: scramblePyraminx },
];

export const DEFAULT_EVENT = '333';

export function getEvent(id: string): ScrambleEvent | undefined {
  return EVENTS.find((e) => e.id === id);
}

export function generateScramble(eventId: string, rng: Rng = Math.random): string {
  const event = getEvent(eventId);
  if (!event) throw new Error(`Evento desconocido: ${eventId}`);
  return event.generate(rng);
}
