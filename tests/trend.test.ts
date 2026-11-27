import { describe, expect, it } from 'vitest';
import { niceTicks, trendSeries } from '../src/stats/trend';
import type { Penalty } from '../src/types';

const s = (timeMs: number, penalty: Penalty = 'none') => ({ timeMs, penalty });

describe('trendSeries', () => {
  it('sin solves devuelve una serie vacía', () => {
    expect(trendSeries([])).toEqual([]);
  });

  it('DNF y +2 en el tiempo efectivo; ao5 a partir del quinto', () => {
    const series = trendSeries([s(10_000), s(11_000, '+2'), s(9000, 'DNF'), s(12_000), s(10_000)]);
    expect(series.map((p) => p.time)).toEqual([10_000, 13_000, null, 12_000, 10_000]);
    expect(series.slice(0, 4).every((p) => p.ao5 === null)).toBe(true);
    // descarta 10 y DNF → (13 + 12 + 10) / 3 = 11.67
    expect(series[4]?.ao5).toBe(11_670);
    expect(series[4]?.ao12).toBeNull();
    expect(series[4]?.n).toBe(5);
  });

  it('una ao5 DNF se muestra como hueco (null)', () => {
    const series = trendSeries([s(1, 'DNF'), s(1, 'DNF'), s(10), s(10), s(10)]);
    expect(series[4]?.ao5).toBeNull();
  });

  it('limita a los últimos N conservando la numeración y las medias', () => {
    const solves = Array.from({ length: 20 }, (_, i) => s(10_000 + i * 100));
    const series = trendSeries(solves, 6);
    expect(series).toHaveLength(6);
    expect(series[0]?.n).toBe(15);
    expect(series[0]?.ao12).not.toBeNull();
  });
});

describe('niceTicks', () => {
  it('marcas redondas que cubren el rango', () => {
    const { ticks, lo, hi } = niceTicks(44_830, 65_210);
    expect(lo).toBeLessThanOrEqual(44_830);
    expect(hi).toBeGreaterThanOrEqual(65_210);
    expect(ticks).toEqual([40_000, 50_000, 60_000, 70_000]);
  });

  it('rango vacío: se abre alrededor del valor', () => {
    const { lo, hi } = niceTicks(10_000, 10_000);
    expect(lo).toBeLessThan(10_000);
    expect(hi).toBeGreaterThan(10_000);
  });
});
