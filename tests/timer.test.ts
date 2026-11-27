import { describe, expect, it } from 'vitest';
import { inspectionLabel, inspectionPenalty, inspectionWarning } from '../src/timer/inspection';
import { Timer } from '../src/timer/timer';

describe('Timer sin inspección', () => {
  it('hold → ready → running → stopped', () => {
    const t = new Timer({ holdMs: 300 });
    expect(t.state).toBe('idle');

    t.press(0);
    expect(t.state).toBe('holding');
    expect(t.update(299)).toBe('holding');
    expect(t.update(300)).toBe('ready');

    t.release(400);
    expect(t.state).toBe('running');
    expect(t.elapsed(1400)).toBe(1000);

    const result = t.press(12_745);
    expect(result).toEqual({ timeMs: 12_345, penalty: 'none' });
    expect(t.state).toBe('stopped');
    expect(t.elapsed(99_999)).toBe(12_345);
  });

  it('soltar antes del hold no arranca el timer', () => {
    const t = new Timer({ holdMs: 300 });
    t.press(0);
    t.release(200);
    expect(t.state).toBe('idle');
  });

  it('release llega a ready aunque no se haya llamado update', () => {
    const t = new Timer({ holdMs: 300 });
    t.press(0);
    t.release(500);
    expect(t.state).toBe('running');
  });

  it('el release de la tecla que detuvo el timer se ignora', () => {
    const t = new Timer({ holdMs: 300 });
    t.press(0);
    t.release(300);
    t.press(1000);
    t.release(1100);
    expect(t.state).toBe('stopped');
  });

  it('si se detuvo con otra tecla, la siguiente pulsación de espacio funciona', () => {
    const t = new Timer({ holdMs: 300 });
    t.press(0);
    t.release(300);
    t.press(1000); // otra tecla: su keyup no llega a release()
    t.press(2000);
    expect(t.state).toBe('holding');
    t.release(2500);
    expect(t.state).toBe('running');
  });

  it('soltar antes de tiempo tras un solve vuelve a stopped', () => {
    const t = new Timer({ holdMs: 300 });
    t.press(0);
    t.release(300);
    t.press(1000);
    t.release(1100);
    t.press(2000);
    t.release(2100);
    expect(t.state).toBe('stopped');
  });

  it('cancel no afecta un solve en marcha', () => {
    const t = new Timer({ holdMs: 300 });
    t.press(0);
    t.release(300);
    t.cancel();
    expect(t.state).toBe('running');
  });

  it('devuelve milisegundos enteros', () => {
    const t = new Timer({ holdMs: 0 });
    t.press(0);
    t.release(0.3);
    expect(t.press(1000.7)?.timeMs).toBe(1000);
  });
});

describe('Timer por fases con pausa', () => {
  function start(phasePauseMs: number) {
    const t = new Timer({ holdMs: 0, phases: 3, phasePauseMs });
    t.press(0);
    t.release(0);
    return t;
  }

  it('la pausa tras cada fase no cuenta en el tiempo', () => {
    const t = start(1000);
    expect(t.press(2000)).toBeNull(); // fase 1: 2.00
    expect(t.isPaused(2500)).toBe(true);
    expect(t.elapsed(2500)).toBe(2000); // congelado
    expect(t.isPaused(3000)).toBe(false);
    expect(t.elapsed(3500)).toBe(2500);
    expect(t.press(6000)).toBeNull(); // fase 2: 5.00 acumulado
    const result = t.press(10_000); // fase 3: 8.00 acumulado
    expect(result).toEqual({ timeMs: 8000, penalty: 'none', splits: [2000, 5000, 8000] });
  });

  it('las pulsaciones durante la pausa se ignoran', () => {
    const t = start(1000);
    t.press(2000);
    expect(t.press(2400)).toBeNull();
    expect(t.splits).toEqual([2000]);
    t.press(4000);
    expect(t.splits).toEqual([2000, 3000]);
  });

  it('sin pausa se comporta como antes', () => {
    const t = start(0);
    t.press(2000);
    expect(t.isPaused(2000)).toBe(false);
    t.press(5000);
    expect(t.press(9000)?.splits).toEqual([2000, 5000, 9000]);
  });

  it('un nuevo solve empieza sin pausa pendiente', () => {
    const t = start(5000);
    t.press(1000); // pausa hasta 6000
    t.press(7000); // pausa hasta 12000
    expect(t.press(13_000)?.timeMs).toBe(3000);
    t.press(9000);
    t.release(9000);
    expect(t.isPaused(9100)).toBe(false);
    expect(t.elapsed(9100)).toBe(100);
  });
});

describe('Timer con inspección', () => {
  function startInspection(t: Timer, at: number) {
    t.press(at);
    t.release(at + 50);
  }

  it('pulsar y soltar inicia la inspección', () => {
    const t = new Timer({ holdMs: 300, inspection: true });
    startInspection(t, 0);
    expect(t.state).toBe('inspecting');
    expect(t.inspectionElapsed(5050)).toBe(5000);
  });

  it('empezar antes de 15 s: sin penalización', () => {
    const t = new Timer({ holdMs: 300, inspection: true });
    startInspection(t, 0);
    t.press(10_000);
    t.release(10_500);
    expect(t.state).toBe('running');
    expect(t.inspectionElapsed(11_000)).toBeNull();
    expect(t.press(20_500)).toEqual({ timeMs: 10_000, penalty: 'none' });
  });

  it('empezar entre 15 y 17 s: +2', () => {
    const t = new Timer({ holdMs: 300, inspection: true });
    startInspection(t, 0);
    t.press(15_500);
    t.release(16_050);
    expect(t.press(26_050)?.penalty).toBe('+2');
  });

  it('empezar después de 17 s: DNF', () => {
    const t = new Timer({ holdMs: 300, inspection: true });
    startInspection(t, 0);
    t.press(17_000);
    t.release(17_500);
    expect(t.press(20_000)?.penalty).toBe('DNF');
  });

  it('soltar antes del hold vuelve a la inspección', () => {
    const t = new Timer({ holdMs: 300, inspection: true });
    startInspection(t, 0);
    t.press(5000);
    t.release(5100);
    expect(t.state).toBe('inspecting');
    expect(t.inspectionElapsed(6050)).toBe(6000);
  });

  it('cancel aborta la inspección', () => {
    const t = new Timer({ holdMs: 300, inspection: true });
    startInspection(t, 0);
    t.cancel();
    expect(t.state).toBe('idle');
    expect(t.inspectionElapsed(1000)).toBeNull();
  });
});

describe('inspección WCA', () => {
  it('penalización según el tiempo', () => {
    expect(inspectionPenalty(0)).toBe('none');
    expect(inspectionPenalty(15_000)).toBe('none');
    expect(inspectionPenalty(15_001)).toBe('+2');
    expect(inspectionPenalty(17_000)).toBe('+2');
    expect(inspectionPenalty(17_001)).toBe('DNF');
  });

  it('avisos a los 8 y 12 s', () => {
    expect(inspectionWarning(7999)).toBe('none');
    expect(inspectionWarning(8000)).toBe('8s');
    expect(inspectionWarning(12_000)).toBe('12s');
  });

  it('cuenta regresiva', () => {
    expect(inspectionLabel(0)).toBe('15');
    expect(inspectionLabel(999)).toBe('15');
    expect(inspectionLabel(1000)).toBe('14');
    expect(inspectionLabel(14_999)).toBe('1');
    expect(inspectionLabel(15_500)).toBe('+2');
    expect(inspectionLabel(17_500)).toBe('DNF');
  });
});
