import { describe, expect, it } from 'vitest';
import { formatMs, formatSolve, formatStat } from '../src/format';

describe('formatMs', () => {
  it('s.cc bajo un minuto', () => {
    expect(formatMs(0)).toBe('0.00');
    expect(formatMs(12_340)).toBe('12.34');
    expect(formatMs(9_050)).toBe('9.05');
  });

  it('trunca los centisegundos', () => {
    expect(formatMs(12_349)).toBe('12.34');
  });

  it('m:ss.cc sobre un minuto', () => {
    expect(formatMs(65_210)).toBe('1:05.21');
    expect(formatMs(600_000)).toBe('10:00.00');
  });

  it('DNF para Infinity', () => {
    expect(formatMs(Infinity)).toBe('DNF');
  });
});

describe('formatSolve', () => {
  it('muestra penalizaciones', () => {
    expect(formatSolve({ timeMs: 12_340, penalty: 'none' })).toBe('12.34');
    expect(formatSolve({ timeMs: 10_340, penalty: '+2' })).toBe('12.34+');
    expect(formatSolve({ timeMs: 12_340, penalty: 'DNF' })).toBe('DNF');
  });
});

describe('formatStat', () => {
  it('null se muestra como —', () => {
    expect(formatStat(null)).toBe('—');
    expect(formatStat(12_340)).toBe('12.34');
  });
});
