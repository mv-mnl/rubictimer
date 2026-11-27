import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultData,
  exportData,
  importData,
  loadData,
  saveData,
  STORAGE_KEY,
  type KeyValueStorage,
} from '../src/storage/sessions';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

function sampleData() {
  const data = createDefaultData();
  data.sessions[0]!.solves.push({
    id: 'a',
    timeMs: 12_345,
    penalty: '+2',
    scramble: "R U R' U'",
    event: '333',
    date: 1_700_000_000_000,
  });
  return data;
}

describe('sesiones', () => {
  it('datos por defecto: una sesión 3x3 vacía', () => {
    const data = createDefaultData();
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0]!.event).toBe('333');
    expect(data.currentSessionId).toBe(data.sessions[0]!.id);
  });

  it('guarda y carga desde storage', () => {
    const storage = memoryStorage();
    const data = sampleData();
    saveData(storage, data);
    expect(loadData(storage)).toEqual(data);
  });

  it('sin datos guardados devuelve datos nuevos', () => {
    expect(loadData(memoryStorage()).sessions).toHaveLength(1);
  });

  it('con datos corruptos empieza de cero', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = memoryStorage({ [STORAGE_KEY]: '{no es json' });
    expect(loadData(storage).sessions[0]!.solves).toHaveLength(0);
    warn.mockRestore();
  });

  it('exportar e importar conserva los datos', () => {
    const data = sampleData();
    expect(importData(exportData(data))).toEqual(data);
  });

  it('importar rechaza JSON inválido o con otro formato', () => {
    expect(() => importData('nope')).toThrow('JSON');
    expect(() => importData('{"foo": 1}')).toThrow();
    const bad = sampleData();
    (bad.sessions[0]!.solves[0] as { penalty: string }).penalty = '+3';
    expect(() => importData(JSON.stringify(bad))).toThrow('Solve');
  });

  it('conserva las fases de un solve y el método de práctica', () => {
    const data = sampleData();
    data.settings.practiceMethod = 'cfop';
    Object.assign(data.sessions[0]!.solves[0]!, {
      splits: [2000, 9000, 11_000, 12_345],
      method: 'cfop',
    });
    expect(importData(exportData(data))).toEqual(data);
  });

  it('rechaza fases mal formadas', () => {
    const data = sampleData();
    Object.assign(data.sessions[0]!.solves[0]!, { splits: [5000, 3000] });
    expect(() => importData(JSON.stringify(data))).toThrow('fases');
  });

  it('datos antiguos sin practiceMethod usan el timer normal', () => {
    const data = sampleData() as unknown as { settings: Record<string, unknown> };
    delete data.settings.practiceMethod;
    expect(importData(JSON.stringify(data)).settings.practiceMethod).toBeNull();
  });

  it('corrige un currentSessionId inexistente', () => {
    const data = sampleData();
    data.currentSessionId = 'no-existe';
    expect(importData(JSON.stringify(data)).currentSessionId).toBe(data.sessions[0]!.id);
  });
});
