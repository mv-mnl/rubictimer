import { faceTurnScramble, type MoveDef, type Rng } from './faceTurn';
import { MOVES_3X3 } from './scramble3x3';

// Caras exteriores + giros dobles Rw, Uw, Fw (notación WCA)
export const MOVES_4X4: readonly MoveDef[] = [
  ...MOVES_3X3,
  { name: 'Rw', axis: 0 },
  { name: 'Uw', axis: 1 },
  { name: 'Fw', axis: 2 },
];

export function scramble4x4(rng: Rng = Math.random, length = 40): string {
  return faceTurnScramble(MOVES_4X4, length, rng).join(' ');
}
