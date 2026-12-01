import { createAlgPrefs, parseAlgPrefs, type AlgPrefs } from '../algorithms/trainer';
import { getMethod } from '../practice/methods';
import { DEFAULT_EVENT, getEvent } from '../scramble';
import type { Penalty, Solve } from '../types';

export interface Session {
  id: string;
  name: string;
  event: string;
  createdAt: number;
  solves: Solve[];
}

export interface Settings {
  inspection: boolean;
  holdMs: number;
  /** Método de la práctica por fases, o `null` para el timer normal. */
  practiceMethod: string | null;
  /** Práctica por fases: pausa (ms) tras cada fase que no cuenta en el tiempo. */
  phasePauseMs: number;
}

export interface AppData {
  version: 1;
  currentSessionId: string;
  settings: Settings;
  sessions: Session[];
  /** Algoritmos: favoritos, propios, casos a practicar y tiempos por caso. */
  algs: AlgPrefs;
}

export const STORAGE_KEY = 'rubictimer:data';

/** Subconjunto de `Storage` que usamos (permite pasar un mock en tests). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_SETTINGS: Settings = {
  inspection: false,
  holdMs: 300,
  practiceMethod: null,
  phasePauseMs: 1000,
};

/** `crypto.randomUUID` solo existe en contextos seguros (no en http://IP-de-la-LAN). */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createSession(name: string, event: string = DEFAULT_EVENT): Session {
  return { id: newId(), name, event, createdAt: Date.now(), solves: [] };
}

export function createDefaultData(): AppData {
  const session = createSession('Sesión 1');
  return {
    version: 1,
    currentSessionId: session.id,
    settings: { ...DEFAULT_SETTINGS },
    sessions: [session],
    algs: createAlgPrefs(),
  };
}

// ---------- Validación ----------

const PENALTIES: readonly Penalty[] = ['none', '+2', 'DNF'];

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseSolve(raw: unknown): Solve {
  if (
    !isObject(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.timeMs !== 'number' ||
    !Number.isFinite(raw.timeMs) ||
    raw.timeMs < 0 ||
    !PENALTIES.includes(raw.penalty as Penalty) ||
    typeof raw.scramble !== 'string' ||
    typeof raw.event !== 'string' ||
    typeof raw.date !== 'number'
  ) {
    throw new Error('Solve inválido');
  }
  const solve: Solve = {
    id: raw.id,
    timeMs: Math.round(raw.timeMs),
    penalty: raw.penalty as Penalty,
    scramble: raw.scramble,
    event: raw.event,
    date: raw.date,
  };
  if (raw.splits !== undefined) {
    const splits = raw.splits;
    if (
      !Array.isArray(splits) ||
      !splits.every(
        (t, i) =>
          typeof t === 'number' &&
          Number.isFinite(t) &&
          t >= (i === 0 ? 0 : (splits[i - 1] as number)),
      )
    ) {
      throw new Error('Solve inválido: fases mal formadas');
    }
    solve.splits = splits.map((t: number) => Math.round(t));
  }
  if (typeof raw.method === 'string') solve.method = raw.method;
  return solve;
}

function parseSession(raw: unknown): Session {
  if (
    !isObject(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.name !== 'string' ||
    typeof raw.event !== 'string' ||
    !Array.isArray(raw.solves)
  ) {
    throw new Error('Sesión inválida');
  }
  return {
    id: raw.id,
    name: raw.name,
    event: getEvent(raw.event) ? raw.event : DEFAULT_EVENT,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    solves: raw.solves.map(parseSolve),
  };
}

function parseSettings(raw: unknown): Settings {
  if (!isObject(raw)) return { ...DEFAULT_SETTINGS };
  return {
    inspection: typeof raw.inspection === 'boolean' ? raw.inspection : DEFAULT_SETTINGS.inspection,
    holdMs:
      typeof raw.holdMs === 'number' && raw.holdMs >= 0 ? raw.holdMs : DEFAULT_SETTINGS.holdMs,
    practiceMethod:
      typeof raw.practiceMethod === 'string' && getMethod(raw.practiceMethod)
        ? raw.practiceMethod
        : null,
    phasePauseMs:
      typeof raw.phasePauseMs === 'number' && raw.phasePauseMs >= 0
        ? raw.phasePauseMs
        : DEFAULT_SETTINGS.phasePauseMs,
  };
}

/** Valida datos desconocidos (JSON importado o de localStorage). Lanza `Error` si no son válidos. */
export function parseAppData(raw: unknown): AppData {
  if (!isObject(raw) || raw.version !== 1 || !Array.isArray(raw.sessions)) {
    throw new Error('Formato de datos no reconocido');
  }
  const sessions = raw.sessions.map(parseSession);
  if (sessions.length === 0) throw new Error('No hay sesiones');
  const currentSessionId =
    typeof raw.currentSessionId === 'string' && sessions.some((s) => s.id === raw.currentSessionId)
      ? raw.currentSessionId
      : sessions[0]!.id;
  return {
    version: 1,
    currentSessionId,
    settings: parseSettings(raw.settings),
    sessions,
    algs: parseAlgPrefs(raw.algs),
  };
}

// ---------- Persistencia ----------

/** Carga los datos; si no hay o están corruptos, devuelve datos nuevos. */
export function loadData(storage: KeyValueStorage): AppData {
  const text = storage.getItem(STORAGE_KEY);
  if (text === null) return createDefaultData();
  try {
    return parseAppData(JSON.parse(text));
  } catch (err) {
    console.warn('Datos guardados inválidos; se empieza de cero', err);
    return createDefaultData();
  }
}

export function saveData(storage: KeyValueStorage, data: AppData): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function exportData(data: AppData): string {
  return JSON.stringify(data, null, 2);
}

/** Importa un JSON exportado. Lanza `Error` con un mensaje legible si no es válido. */
export function importData(text: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido');
  }
  return parseAppData(raw);
}
