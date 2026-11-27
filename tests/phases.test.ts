import { describe, expect, it } from 'vitest';
import { getMethod, METHODS } from '../src/practice/methods';
import {
  analyzePhases,
  MIN_SOLVES_FOR_ADVICE,
  phaseDurations,
  RECENT_WINDOW,
} from '../src/stats/phases';
import { Timer } from '../src/timer/timer';
import type { Penalty } from '../src/types';

const cfop = getMethod('cfop')!;

/** Solve CFOP a partir de las duraciones de cada fase (en segundos). */
function cfopSolve(durations: number[], penalty: Penalty = 'none', method = 'cfop') {
  let acc = 0;
  const splits = durations.map((d) => (acc += d * 1000));
  return { penalty, splits, method };
}

describe('métodos', () => {
  it('cada método tiene referencia y consejo por fase, y la referencia suma 1', () => {
    for (const m of METHODS) {
      expect(m.reference).toHaveLength(m.phases.length);
      expect(m.tips).toHaveLength(m.phases.length);
      expect(m.reference.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    }
  });
});

describe('phaseDurations', () => {
  it('convierte acumulados en duraciones', () => {
    expect(phaseDurations([2000, 9000, 11_000, 14_000])).toEqual([2000, 7000, 2000, 3000]);
  });
});

describe('analyzePhases', () => {
  it('sin solves: todo null y sin recomendación', () => {
    const a = analyzePhases([], cfop);
    expect(a.count).toBe(0);
    expect(a.focus).toBeNull();
    expect(a.phases.every((p) => p.mean === null && p.share === null)).toBe(true);
  });

  it('calcula último, media, mejor y proporción por fase', () => {
    const a = analyzePhases([cfopSolve([2, 8, 3, 3]), cfopSolve([4, 12, 3, 5])], cfop);
    const [cross, f2l, oll, pll] = a.phases;
    expect(cross).toMatchObject({ last: 4000, mean: 3000, best: 2000 });
    expect(f2l).toMatchObject({ last: 12_000, mean: 10_000, best: 8000 });
    expect(oll?.stdDev).toBe(0);
    expect(pll?.mean).toBe(4000);
    // total medio = 3 + 10 + 3 + 4 = 20 s
    expect(f2l?.share).toBeCloseTo(0.5);
    expect(a.phases.reduce((s, p) => s + (p.share ?? 0), 0)).toBeCloseTo(1);
  });

  it('media reciente, historial por fase y suma de mejores', () => {
    const solves = [
      cfopSolve([2, 8, 3, 3]),
      cfopSolve([4, 12, 3, 5]),
      cfopSolve([3, 10, 1, 4]),
      cfopSolve([3, 10, 3, 4]),
      cfopSolve([3, 10, 3, 4]),
    ];
    const four = analyzePhases(solves.slice(0, RECENT_WINDOW - 1), cfop);
    expect(four.phases[0]?.recent).toBeNull();
    const a = analyzePhases(solves, cfop);
    expect(a.phases[0]?.history).toEqual([2000, 4000, 3000, 3000, 3000]);
    expect(a.phases[0]?.recent).toBe(3000);
    // mejores: 2 + 8 + 1 + 3 = 14 s, aunque ningún solve real lo logró
    expect(a.sumOfBest).toBe(14_000);
    expect(analyzePhases([], cfop).sumOfBest).toBeNull();
  });

  it('ignora DNF, solves de otro método y solves sin fases completas', () => {
    const a = analyzePhases(
      [
        cfopSolve([2, 8, 3, 3]),
        cfopSolve([9, 9, 9, 9], 'DNF'),
        cfopSolve([9, 9, 9, 9], 'none', 'roux'),
        { penalty: 'none', splits: [1000, 2000], method: 'cfop' },
        { penalty: 'none' },
      ],
      cfop,
    );
    expect(a.count).toBe(1);
  });

  it('cuenta los +2 usando los tiempos crudos', () => {
    expect(analyzePhases([cfopSolve([2, 8, 3, 3], '+2')], cfop).count).toBe(1);
  });

  it(`no recomienda nada con menos de ${MIN_SOLVES_FOR_ADVICE} solves`, () => {
    const solves = Array.from({ length: MIN_SOLVES_FOR_ADVICE - 1 }, () =>
      cfopSolve([2, 20, 2, 2]),
    );
    expect(analyzePhases(solves, cfop).focus).toBeNull();
  });

  it('recomienda la fase que más se pasa de la referencia', () => {
    // total 20 s: F2L 14 s = 70 % frente a 48 % típico
    const solves = Array.from({ length: 5 }, () => cfopSolve([2, 14, 2, 2]));
    const focus = analyzePhases(solves, cfop).focus;
    expect(focus?.name).toBe('F2L');
    expect(focus?.index).toBe(1);
    expect(focus?.excessShare).toBeCloseTo(0.22);
    expect(focus?.excessMs).toBeCloseTo(4400);
    expect(focus?.tip).toBe(cfop.tips[1]);
  });

  it('sin recomendación si las fases siguen la referencia', () => {
    // 12 / 48 / 18 / 22 % exactos sobre 10 s
    const solves = Array.from({ length: 5 }, () => cfopSolve([1.2, 4.8, 1.8, 2.2]));
    expect(analyzePhases(solves, cfop).focus).toBeNull();
  });
});

describe('Timer por fases', () => {
  function run(t: Timer) {
    t.press(0);
    t.release(300); // empieza en 300
  }

  it('cada pulsación cierra una fase y la última detiene el timer', () => {
    const t = new Timer({ holdMs: 300, phases: 4 });
    run(t);
    expect(t.press(2300)).toBeNull();
    t.release(2350);
    expect(t.state).toBe('running');
    expect(t.splits).toEqual([2000]);
    expect(t.press(9300)).toBeNull();
    t.release(9350);
    expect(t.press(11_300)).toBeNull();
    t.release(11_350);
    const result = t.press(14_300);
    expect(result).toEqual({
      timeMs: 14_000,
      penalty: 'none',
      splits: [2000, 9000, 11_000, 14_000],
    });
    expect(t.state).toBe('stopped');
  });

  it('el siguiente solve empieza con las fases vacías', () => {
    const t = new Timer({ holdMs: 300, phases: 2 });
    run(t);
    t.press(1300);
    t.release(1350);
    t.press(2300);
    t.release(2350);
    t.press(3000);
    t.release(3300);
    expect(t.state).toBe('running');
    expect(t.splits).toEqual([]);
  });

  it('con una sola fase no devuelve splits', () => {
    const t = new Timer({ holdMs: 300 });
    run(t);
    expect(t.press(1300)).toEqual({ timeMs: 1000, penalty: 'none' });
  });
});
