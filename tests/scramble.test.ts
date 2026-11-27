import { describe, expect, it } from 'vitest';
import { EVENTS, generateScramble } from '../src/scramble';
import { scramble2x2 } from '../src/scramble/scramble2x2';
import { MOVES_3X3, scramble3x3 } from '../src/scramble/scramble3x3';
import { MOVES_4X4, scramble4x4 } from '../src/scramble/scramble4x4';
import { scramblePyraminx } from '../src/scramble/pyraminx';
import type { MoveDef, Rng } from '../src/scramble/faceTurn';

/** RNG determinista (mulberry32) para que los tests sean reproducibles. */
function seeded(seed: number): Rng {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const baseMove = (m: string) => m.replace(/['2]$/, '');

function axisOf(moves: readonly MoveDef[], move: string): number {
  const def = moves.find((d) => d.name === baseMove(move));
  if (!def) throw new Error(`Movimiento inesperado: ${move}`);
  return def.axis;
}

const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

describe('scramble 3x3', () => {
  it('tiene 20 movimientos válidos', () => {
    for (const seed of SEEDS) {
      const moves = scramble3x3(seeded(seed)).split(' ');
      expect(moves).toHaveLength(20);
      for (const m of moves) expect(m).toMatch(/^[RLUDFB]['2]?$/);
    }
  });

  it("no repite cara consecutiva (R R')", () => {
    for (const seed of SEEDS) {
      const moves = scramble3x3(seeded(seed)).split(' ');
      for (let i = 1; i < moves.length; i++) {
        expect(baseMove(moves[i]!)).not.toBe(baseMove(moves[i - 1]!));
      }
    }
  });

  it('no tiene tres movimientos seguidos del mismo eje (R L R)', () => {
    for (const seed of SEEDS) {
      const moves = scramble3x3(seeded(seed)).split(' ');
      for (let i = 2; i < moves.length; i++) {
        const axes = [moves[i - 2]!, moves[i - 1]!, moves[i]!].map((m) => axisOf(MOVES_3X3, m));
        expect(axes[0] === axes[1] && axes[1] === axes[2]).toBe(false);
      }
    }
  });

  it('usa Math.random por defecto', () => {
    expect(scramble3x3().split(' ')).toHaveLength(20);
  });
});

describe('scramble 2x2', () => {
  it('11 movimientos de R, U, F sin repetir cara', () => {
    for (const seed of SEEDS) {
      const moves = scramble2x2(seeded(seed)).split(' ');
      expect(moves).toHaveLength(11);
      for (let i = 0; i < moves.length; i++) {
        expect(moves[i]).toMatch(/^[RUF]['2]?$/);
        if (i > 0) expect(baseMove(moves[i]!)).not.toBe(baseMove(moves[i - 1]!));
      }
    }
  });
});

describe('scramble 4x4', () => {
  it('40 movimientos sin repetir capa dentro de un mismo eje', () => {
    for (const seed of SEEDS) {
      const moves = scramble4x4(seeded(seed)).split(' ');
      expect(moves).toHaveLength(40);
      let run: string[] = [];
      let axis = -1;
      for (const m of moves) {
        const a = axisOf(MOVES_4X4, m);
        if (a !== axis) {
          axis = a;
          run = [];
        }
        expect(run).not.toContain(baseMove(m));
        run.push(baseMove(m));
      }
    }
  });
});

describe('scramble pyraminx', () => {
  it('11 movimientos más 0–4 puntas, sin repetir vértice', () => {
    for (const seed of SEEDS) {
      const moves = scramblePyraminx(seeded(seed)).split(' ');
      const main = moves.slice(0, 11);
      const tips = moves.slice(11);
      for (const m of main) expect(m).toMatch(/^[ULRB]'?$/);
      for (let i = 1; i < main.length; i++) {
        expect(baseMove(main[i]!)).not.toBe(baseMove(main[i - 1]!));
      }
      expect(tips.length).toBeLessThanOrEqual(4);
      for (const t of tips) expect(t).toMatch(/^[ulrb]'?$/);
    }
  });
});

describe('registro de eventos', () => {
  it('genera un scramble para cada evento', () => {
    for (const event of EVENTS) {
      expect(generateScramble(event.id, seeded(1)).length).toBeGreaterThan(0);
    }
  });

  it('falla con un evento desconocido', () => {
    expect(() => generateScramble('nope')).toThrow();
  });
});
