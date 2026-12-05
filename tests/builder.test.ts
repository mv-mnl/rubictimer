import { describe, expect, it } from 'vitest';
import {
  appendMove,
  builderStart,
  checkSolution,
  ignoredStickers,
  parseMoves,
} from '../src/algorithms/builder';
import { ALG_CASES } from '../src/algorithms/cfop';
import { applyMove, invertAlgorithm } from '../src/cube/cube';

const ALL = Object.values(ALG_CASES).flat();
const byId = (id: string) => ALL.find((c) => c.id === id)!;

describe('appendMove', () => {
  it('añade movimientos distintos', () => {
    expect(appendMove(['R'], 'U')).toEqual(['R', 'U']);
  });
  it('combina el mismo movimiento', () => {
    expect(appendMove(['R'], 'R')).toEqual(['R2']);
    expect(appendMove(['R2'], 'R')).toEqual(["R'"]);
    expect(appendMove(['U', 'R'], "R'")).toEqual(['U']);
    expect(appendMove(['r'], 'r')).toEqual(['r2']);
  });
  it('no combina movimientos distintos de la misma cara', () => {
    expect(appendMove(['R'], 'r')).toEqual(['R', 'r']);
  });
  it('rechaza movimientos inválidos', () => {
    expect(() => appendMove([], 'Q')).toThrow();
  });
});

describe('parseMoves', () => {
  it('acepta paréntesis y apóstrofes tipográficos', () => {
    expect(parseMoves("(R U R’ U’) M2'")).toEqual(['R', 'U', "R'", "U'", 'M2']);
  });
  it('lanza si hay un movimiento inválido', () => {
    expect(() => parseMoves('R K')).toThrow();
  });
});

describe('checkSolution', () => {
  it('el algoritmo principal de cada caso lo resuelve', () => {
    for (const c of ALL) {
      expect(checkSolution(c, parseMoves(c.algs[0]!)), c.id).toEqual({ kind: 'solved' });
    }
  });
  it('las alternativas se aceptan (como mucho con un AUF)', () => {
    for (const c of ALL) {
      for (const alg of c.algs) {
        expect(checkSolution(c, parseMoves(alg)).kind, `${c.id}: ${alg}`).not.toBe('wrong');
      }
    }
  });
  it('vacío y secuencias que no resuelven', () => {
    const c = byId('oll-27');
    expect(checkSolution(c, [])).toEqual({ kind: 'empty' });
    expect(checkSolution(c, ['R', 'U'])).toEqual({ kind: 'wrong' });
  });
  it('detecta que falta un AUF al final', () => {
    const c = byId('pll-T');
    expect(checkSolution(c, parseMoves(`${c.algs[0]} U`))).toEqual({
      kind: 'post-auf',
      auf: "U'",
    });
  });
  it('detecta que funciona empezando con un AUF', () => {
    const c = byId('oll-27');
    expect(checkSolution(c, parseMoves(`U ${c.algs[0]}`)).kind).toBe('pre-auf');
  });
  it('con el AUF de inicio aplicado, la repetición resuelve el caso', () => {
    const c = byId('oll-27');
    const moves = parseMoves(`U ${c.algs[0]}`);
    const v = checkSolution(c, moves);
    expect(v.kind).toBe('pre-auf');
    if (v.kind !== 'pre-auf') return;
    const start = applyMove(builderStart(c), v.auf);
    expect(checkSolution(c, moves, start).kind).toBe('solved');
  });
  it('admite rotaciones', () => {
    const c = byId('oll-27');
    expect(checkSolution(c, parseMoves(`y ${c.algs[0]} y'`)).kind).not.toBe('wrong');
  });
  it('la inversa del caso parte del estado del constructor', () => {
    const c = byId('f2l-1');
    expect(builderStart(c)).toBeDefined();
    expect(checkSolution(c, parseMoves(invertAlgorithm(invertAlgorithm(c.algs[0]!)))).kind).toBe(
      'solved',
    );
  });
});

describe('ignoredStickers', () => {
  it('en PLL no se ignora nada; en OLL solo laterales de la última capa', () => {
    const c = byId('oll-27');
    const s = builderStart(c);
    expect(ignoredStickers(s, 'pll').some(Boolean)).toBe(false);
    const oll = ignoredStickers(s, 'oll');
    expect(oll.filter(Boolean).length).toBe(12);
    expect(s.stickers.filter((_, i) => oll[i]).every((st) => st.color !== 'U')).toBe(true);
    expect(ignoredStickers(s, 'f2l').filter(Boolean).length).toBe(20);
  });
});
