import { describe, expect, it } from 'vitest';
import {
  applyAlgorithm,
  applyMove,
  createCube,
  facelets,
  isSolved,
  parseMove,
  type Face,
} from '../src/cube/cube';
import { scramble3x3 } from '../src/scramble/scramble3x3';
import { scramble4x4 } from '../src/scramble/scramble4x4';

/** Inversa de un algoritmo: orden al revés y sentido contrario. */
function invert(alg: string): string {
  return alg
    .split(' ')
    .reverse()
    .map((m) => (m.endsWith("'") ? m.slice(0, -1) : m.endsWith('2') ? m : `${m}'`))
    .join(' ');
}

const row = (s: string) => s.split('') as Face[];

describe('parseMove', () => {
  it('interpreta la notación WCA', () => {
    expect(parseMove('R')).toEqual({ face: 'R', depth: 1, turns: 1 });
    expect(parseMove("U'")).toEqual({ face: 'U', depth: 1, turns: 3 });
    expect(parseMove('F2')).toEqual({ face: 'F', depth: 1, turns: 2 });
    expect(parseMove('Rw')).toEqual({ face: 'R', depth: 2, turns: 1 });
    expect(parseMove("3Uw'")).toEqual({ face: 'U', depth: 3, turns: 3 });
  });

  it('rechaza movimientos desconocidos', () => {
    expect(() => parseMove('X')).toThrow();
  });
});

describe('cubo 3x3', () => {
  it('empieza resuelto con 54 stickers', () => {
    const cube = createCube(3);
    expect(cube.stickers).toHaveLength(54);
    expect(isSolved(cube)).toBe(true);
  });

  it('R sube la columna derecha de F a U', () => {
    const f = facelets(applyMove(createCube(3), 'R'));
    expect(f.U.map((r) => r[2])).toEqual(['F', 'F', 'F']);
    expect(f.F.map((r) => r[2])).toEqual(['D', 'D', 'D']);
    expect(f.B.map((r) => r[0])).toEqual(['U', 'U', 'U']); // la columna de B junto a R
    expect(f.R.flat().every((c) => c === 'R')).toBe(true);
  });

  it('U mueve la fila superior de F a L', () => {
    const f = facelets(applyMove(createCube(3), 'U'));
    expect(f.L[0]).toEqual(row('FFF'));
    expect(f.F[0]).toEqual(row('RRR'));
    expect(f.R[0]).toEqual(row('BBB'));
    expect(f.B[0]).toEqual(row('LLL'));
  });

  it('F lleva la columna derecha de L a la fila inferior de U', () => {
    const f = facelets(applyMove(createCube(3), 'F'));
    expect(f.U[2]).toEqual(row('LLL'));
    expect(f.R.map((r) => r[0])).toEqual(['U', 'U', 'U']);
    expect(f.D[0]).toEqual(row('RRR'));
  });

  it("R U R' U' (sexy move) deja el patrón conocido en U", () => {
    const f = facelets(applyAlgorithm(createCube(3), "R U R' U'"));
    // Verificado a mano: la esquina UBR queda con el naranja (L) arriba
    expect(f.U).toEqual([row('UUL'), row('UUF'), row('UUF')]);
  });

  it('cuatro giros o un movimiento y su inversa vuelven a resuelto', () => {
    for (const m of ['R', 'L', 'U', 'D', 'F', 'B']) {
      expect(isSolved(applyAlgorithm(createCube(3), `${m} ${m} ${m} ${m}`))).toBe(true);
      expect(isSolved(applyAlgorithm(createCube(3), `${m} ${m}'`))).toBe(true);
      expect(isSolved(applyAlgorithm(createCube(3), `${m}2 ${m}2`))).toBe(true);
    }
  });

  it('el sexy move repetido 6 veces vuelve a resuelto', () => {
    const alg = Array(6).fill("R U R' U'").join(' ');
    const once = applyAlgorithm(createCube(3), "R U R' U'");
    expect(isSolved(once)).toBe(false);
    expect(isSolved(applyAlgorithm(createCube(3), alg))).toBe(true);
  });

  it('un scramble seguido de su inversa vuelve a resuelto', () => {
    for (let i = 0; i < 20; i++) {
      const s = scramble3x3();
      const scrambled = applyAlgorithm(createCube(3), s);
      expect(isSolved(applyAlgorithm(scrambled, invert(s)))).toBe(true);
    }
  });

  it('cada color sigue apareciendo 9 veces tras un scramble', () => {
    const f = facelets(applyAlgorithm(createCube(3), scramble3x3()));
    const all = Object.values(f).flat(2);
    for (const c of ['U', 'R', 'F', 'D', 'L', 'B']) {
      expect(all.filter((x) => x === c)).toHaveLength(9);
    }
  });
});

describe('cubo 2x2 y 4x4', () => {
  it('R en 2x2', () => {
    const f = facelets(applyMove(createCube(2), 'R'));
    expect(f.U.map((r) => r[1])).toEqual(['F', 'F']);
    expect(f.U.map((r) => r[0])).toEqual(['U', 'U']);
  });

  it('Rw en 4x4 gira dos capas, R solo una', () => {
    const wide = facelets(applyMove(createCube(4), 'Rw'));
    expect(wide.U[0]).toEqual(row('UUFF'));
    const outer = facelets(applyMove(createCube(4), 'R'));
    expect(outer.U[0]).toEqual(row('UUUF'));
  });

  it('scramble 4x4 e inversa vuelven a resuelto', () => {
    const s = scramble4x4();
    expect(isSolved(applyAlgorithm(applyAlgorithm(createCube(4), s), invert(s)))).toBe(true);
  });
});
