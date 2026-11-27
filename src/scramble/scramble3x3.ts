import { faceTurnScramble, type MoveDef, type Rng } from './faceTurn';

// Ejes: 0 = R/L, 1 = U/D, 2 = F/B
export const MOVES_3X3: readonly MoveDef[] = [
  { name: 'R', axis: 0 },
  { name: 'L', axis: 0 },
  { name: 'U', axis: 1 },
  { name: 'D', axis: 1 },
  { name: 'F', axis: 2 },
  { name: 'B', axis: 2 },
];

export function scramble3x3(rng: Rng = Math.random, length = 20): string {
  return faceTurnScramble(MOVES_3X3, length, rng).join(' ');
}
