import { faceTurnScramble, type MoveDef, type Rng } from './faceTurn';

// En 2x2 basta con R, U y F (las caras opuestas son equivalentes salvo rotación)
export const MOVES_2X2: readonly MoveDef[] = [
  { name: 'R', axis: 0 },
  { name: 'U', axis: 1 },
  { name: 'F', axis: 2 },
];

export function scramble2x2(rng: Rng = Math.random, length = 11): string {
  return faceTurnScramble(MOVES_2X2, length, rng).join(' ');
}
