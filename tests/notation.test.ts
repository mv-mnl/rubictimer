import { describe, expect, it } from 'vitest';
import { moveArrows, NOTATION } from '../src/algorithms/notation';
import { applyMove, createCube, stickersInMove, type Vec } from '../src/cube/cube';

const MOVES = [
  'R',
  'L',
  'U',
  'D',
  'F',
  'B',
  'r',
  'u',
  'f',
  'l',
  'd',
  'b',
  'M',
  'E',
  'S',
  'x',
  'y',
  'z',
];

describe('moveArrows', () => {
  it('cada flecha apunta hacia donde se mueven de verdad los stickers', () => {
    const solved = createCube(3);
    for (const base of MOVES) {
      for (const token of [base, `${base}'`]) {
        const arrows = moveArrows(token);
        expect(arrows.length, token).toBeGreaterThan(0);
        const after = applyMove(solved, token);
        for (const { from, to } of arrows) {
          const along = [0, 1, 2].find((i) => from[i] !== to[i])!;
          const drawOn = [0, 1, 2].find((i) => from[i] === 3)!;
          // Sticker del centro de la línea de la flecha
          const target: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
          target[drawOn] = 2;
          const i = solved.stickers.findIndex(
            (st) => st.pos.join() === target.join() && st.normal[drawOn] === 1,
          );
          expect(i, `${token}: sticker`).toBeGreaterThanOrEqual(0);
          const moved = after.stickers[i]!.pos[along]! - solved.stickers[i]!.pos[along]!;
          expect(Math.sign(moved), token).toBe(Math.sign(to[along]! - from[along]!));
        }
      }
    }
  });

  it('dibuja una flecha por capa: wide 2, rotación 3', () => {
    expect(moveArrows('R')).toHaveLength(1);
    expect(moveArrows('r')).toHaveLength(2);
    expect(moveArrows('M')).toHaveLength(1);
    expect(moveArrows('y')).toHaveLength(3);
  });
});

describe('stickersInMove', () => {
  it('marca las capas que gira cada movimiento', () => {
    const cube = createCube(3);
    const count = (m: string) => stickersInMove(cube, m).filter(Boolean).length;
    expect(count('R')).toBe(21); // 9 de la cara + 12 de los lados
    expect(count('M')).toBe(12);
    expect(count('r')).toBe(33);
    expect(count('x')).toBe(54);
  });
});

describe('NOTATION', () => {
  it('todos los movimientos de la guía se pueden dibujar', () => {
    for (const section of NOTATION) {
      for (const item of section.items) {
        if (item.move) expect(() => moveArrows(item.move!)).not.toThrow();
      }
    }
  });
});
