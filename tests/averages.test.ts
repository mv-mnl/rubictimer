import { describe, expect, it } from 'vitest';
import {
  averageOf,
  best,
  bestAverage,
  computeStats,
  DNF,
  effectiveTime,
  meanOf,
  median,
  rollingAverages,
  sessionMean,
  standardDeviation,
  trimCount,
  worst,
} from '../src/stats/averages';
import type { Penalty } from '../src/types';

type T = { timeMs: number; penalty: Penalty };

/** Atajo: números = tiempos en segundos; 'DNF' = DNF; '+N' = N segundos con +2. */
function solves(...items: (number | string)[]): T[] {
  return items.map((item) => {
    if (item === 'DNF') return { timeMs: 10_000, penalty: 'DNF' };
    if (typeof item === 'string') return { timeMs: Number(item.slice(1)) * 1000, penalty: '+2' };
    return { timeMs: item * 1000, penalty: 'none' };
  });
}

describe('effectiveTime', () => {
  it('suma 2 s con +2 y devuelve Infinity con DNF', () => {
    expect(effectiveTime({ timeMs: 10_000, penalty: 'none' })).toBe(10_000);
    expect(effectiveTime({ timeMs: 10_000, penalty: '+2' })).toBe(12_000);
    expect(effectiveTime({ timeMs: 10_000, penalty: 'DNF' })).toBe(DNF);
  });
});

describe('trimCount', () => {
  it('descarta 1 en ao5 y ao12, 5 en ao100', () => {
    expect(trimCount(5)).toBe(1);
    expect(trimCount(12)).toBe(1);
    expect(trimCount(50)).toBe(3);
    expect(trimCount(100)).toBe(5);
  });
});

describe('averageOf', () => {
  it('ao5 descarta mejor y peor', () => {
    expect(averageOf(solves(10, 11, 12, 13, 20), 5)).toBe(12_000);
  });

  it('usa solo los últimos N solves', () => {
    expect(averageOf(solves(99, 99, 10, 11, 12, 13, 20), 5)).toBe(12_000);
  });

  it('devuelve null con menos solves de los necesarios', () => {
    expect(averageOf([], 5)).toBeNull();
    expect(averageOf(solves(10, 11, 12, 13), 5)).toBeNull();
    expect(averageOf(solves(...Array(11).fill(10)), 12)).toBeNull();
  });

  it('un DNF en ao5 cuenta como el peor y se descarta', () => {
    expect(averageOf(solves(10, 11, 12, 13, 'DNF'), 5)).toBe(12_000);
  });

  it('dos DNF en ao5 dan DNF', () => {
    expect(averageOf(solves(10, 11, 12, 'DNF', 'DNF'), 5)).toBe(DNF);
  });

  it('aplica +2 antes de ordenar', () => {
    // 10, 11, 12, 14 (12+2), 20 → descarta 10 y 20 → (11+12+14)/3
    expect(averageOf(solves(10, 11, 12, '+12', 20), 5)).toBe(12_330);
  });

  it('+2 que pasa a ser el peor se descarta', () => {
    // 10, 11, 12, 13, 21 (19+2) → (11+12+13)/3
    expect(averageOf(solves(10, 11, 12, 13, '+19'), 5)).toBe(12_000);
  });

  it('redondea al centisegundo', () => {
    // (10.001 + 10.002 + 10.004) / 3 = 10.00233… → 10.00
    const s: T[] = [9000, 10_001, 10_002, 10_004, 11_000].map((timeMs) => ({
      timeMs,
      penalty: 'none',
    }));
    expect(averageOf(s, 5)).toBe(10_000);
  });

  it('ao12 tolera un DNF pero no dos', () => {
    const base = Array(10).fill(10) as number[];
    expect(averageOf(solves(...base, 5, 'DNF'), 12)).toBe(10_000);
    expect(averageOf(solves(...base, 'DNF', 'DNF'), 12)).toBe(DNF);
  });

  it('ao100 tolera hasta cinco DNF', () => {
    const base = Array(95).fill(10) as number[];
    expect(averageOf(solves(...base, ...Array(5).fill('DNF')), 100)).toBe(10_000);
    expect(averageOf(solves(...base.slice(1), ...Array(6).fill('DNF')), 100)).toBe(DNF);
  });
});

describe('meanOf', () => {
  it('mo3 sin recorte', () => {
    expect(meanOf(solves(10, 11, 15), 3)).toBe(12_000);
  });

  it('cualquier DNF en mo3 da DNF', () => {
    expect(meanOf(solves(10, 11, 'DNF'), 3)).toBe(DNF);
  });

  it('cuenta +2', () => {
    expect(meanOf(solves(10, 11, '+13'), 3)).toBe(12_000);
  });

  it('null con menos de 3 solves', () => {
    expect(meanOf(solves(10, 11), 3)).toBeNull();
  });
});

describe('best / worst', () => {
  it('null sin solves', () => {
    expect(best([])).toBeNull();
    expect(worst([])).toBeNull();
  });

  it('el mejor ignora DNF y aplica +2', () => {
    expect(best(solves('DNF', '+9', 12))).toBe(11_000);
  });

  it('DNF si todos son DNF', () => {
    expect(best(solves('DNF', 'DNF'))).toBe(DNF);
  });

  it('el peor es DNF si hay alguno', () => {
    expect(worst(solves(10, 'DNF'))).toBe(DNF);
    expect(worst(solves(10, '+11'))).toBe(13_000);
  });
});

describe('sessionMean / median / standardDeviation', () => {
  it('excluyen DNF', () => {
    expect(sessionMean(solves(10, 20, 'DNF'))).toBe(15_000);
    expect(median(solves(10, 20, 30, 'DNF'))).toBe(20_000);
  });

  it('null si no hay solves válidos', () => {
    expect(sessionMean([])).toBeNull();
    expect(sessionMean(solves('DNF'))).toBeNull();
    expect(median(solves('DNF'))).toBeNull();
    expect(standardDeviation(solves(10))).toBeNull();
  });

  it('mediana con número par de tiempos', () => {
    expect(median(solves(10, 12, 14, 16))).toBe(13_000);
  });

  it('desviación estándar', () => {
    expect(standardDeviation(solves(10, 12, 14))).toBeCloseTo(1632.99, 1);
  });
});

describe('rollingAverages / bestAverage', () => {
  it('calcula la ao5 terminada en cada solve', () => {
    const r = rollingAverages(solves(10, 11, 12, 13, 14, 30), 5);
    expect(r).toEqual([null, null, null, null, 12_000, 13_000]);
  });

  it('mejor ao5 de la sesión', () => {
    // ventanas: 20, 20, 16.67, 13.33 → la mejor es (10 + 10 + 20) / 3
    expect(bestAverage(solves(20, 20, 20, 20, 20, 10, 10, 10), 5)).toBe(13_330);
  });

  it('null si no hay suficientes', () => {
    expect(bestAverage(solves(10, 10), 5)).toBeNull();
  });

  it('un DNF de ao5 no gana a una ao5 numérica', () => {
    expect(bestAverage(solves('DNF', 'DNF', 10, 10, 10), 5)).toBe(DNF);
    expect(bestAverage(solves('DNF', 'DNF', 10, 10, 10, 10), 5)).toBe(10_000);
  });
});

describe('computeStats', () => {
  it('resume una sesión vacía con null', () => {
    const stats = computeStats([]);
    expect(stats.count).toBe(0);
    expect(stats.mean).toBeNull();
    expect(stats.rows.every((r) => r.current === null && r.best === null)).toBe(true);
  });

  it('cuenta penalizaciones', () => {
    const stats = computeStats(solves(10, '+10', 'DNF', 12, 13));
    expect(stats.count).toBe(5);
    expect(stats.solved).toBe(4);
    expect(stats.dnfCount).toBe(1);
    expect(stats.plus2Count).toBe(1);
    const ao5 = stats.rows.find((r) => r.label === 'ao5');
    expect(ao5?.current).toBe(12_330); // 12, 12, 13 tras descartar 10 y DNF
  });
});
