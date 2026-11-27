import { faceTurnScramble, pick, type MoveDef, type Rng } from './faceTurn';

// Cada vértice gira sobre su propio eje
export const MOVES_PYRAMINX: readonly MoveDef[] = [
  { name: 'U', axis: 0 },
  { name: 'L', axis: 1 },
  { name: 'R', axis: 2 },
  { name: 'B', axis: 3 },
];

const TIPS = ['u', 'l', 'r', 'b'];

export function scramblePyraminx(rng: Rng = Math.random, length = 11): string {
  const moves = faceTurnScramble(MOVES_PYRAMINX, length, rng, ['', "'"]);
  // Puntas: cada una puede no girarse, o girarse en un sentido u otro
  for (const tip of TIPS) {
    const suffix = pick([null, '', "'"], rng);
    if (suffix !== null) moves.push(tip + suffix);
  }
  return moves.join(' ');
}
