/**
 * Preferencias de algoritmos del usuario (favoritos, algoritmos propios, casos
 * a practicar y tiempos por caso) y lógica del modo práctica. Sin DOM.
 */
import { createCube, invertAlgorithm, tokenize } from '../cube/cube.ts';
import {
  caseState,
  f2lSignature,
  isF2LSolved,
  isRestOfF2LSolved,
  ollSignature,
  pllSignature,
} from './cases.ts';
import type { AlgCase, AlgSet } from './cfop.ts';
import { toFaceTurns } from './normalize.ts';

export interface AlgPrefs {
  /** Algoritmo favorito de cada caso (por id de caso). */
  favorites: Record<string, string>;
  /** Algoritmos añadidos por el usuario, por id de caso. */
  custom: Record<string, string[]>;
  /** Casos elegidos para practicar. */
  selected: string[];
  /** Últimos tiempos de práctica (ms) de cada caso, del más antiguo al más reciente. */
  times: Record<string, number[]>;
  /** Cuánto se sabe cada caso, puntuado por el usuario (sin puntuar = ausente). */
  knowledge: Record<string, Knowledge>;
  /** Repetición espaciada: cuándo toca repasar cada caso. */
  review: Record<string, Review>;
  /** Modo reconocimiento: aciertos y fallos por caso. */
  recog: Record<string, RecogStats>;
}

export interface Review {
  /** Timestamp (ms) a partir del cual toca repasarlo. */
  due: number;
  /** Intervalo actual en días (0 = volver a verlo hoy). */
  interval: number;
}

export interface RecogStats {
  right: number;
  wrong: number;
}

export type Knowledge = 'good' | 'medium' | 'bad';
export const KNOWLEDGE_LEVELS: readonly Knowledge[] = ['good', 'medium', 'bad'];
export const KNOWLEDGE_LABEL: Record<Knowledge, string> = {
  good: 'Bien',
  medium: 'Medio',
  bad: 'Mal',
};

export const MAX_TIMES_PER_CASE = 50;
const MAX_CUSTOM_PER_CASE = 20;
const MAX_ALG_LENGTH = 300;

export function createAlgPrefs(): AlgPrefs {
  return {
    favorites: {},
    custom: {},
    selected: [],
    times: {},
    knowledge: {},
    review: {},
    recog: {},
  };
}

// ---------- Validación de datos guardados ----------

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

const isAlgString = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= MAX_ALG_LENGTH;

/** Valida las preferencias guardadas; descarta lo que no tenga el formato esperado. */
export function parseAlgPrefs(raw: unknown): AlgPrefs {
  const prefs = createAlgPrefs();
  if (!isObject(raw)) return prefs;
  if (isObject(raw.favorites)) {
    for (const [id, alg] of Object.entries(raw.favorites)) {
      if (isAlgString(alg)) prefs.favorites[id] = alg;
    }
  }
  if (isObject(raw.custom)) {
    for (const [id, algs] of Object.entries(raw.custom)) {
      if (!Array.isArray(algs)) continue;
      const valid = algs.filter(isAlgString).slice(0, MAX_CUSTOM_PER_CASE);
      if (valid.length) prefs.custom[id] = valid;
    }
  }
  if (Array.isArray(raw.selected)) {
    prefs.selected = [
      ...new Set(raw.selected.filter((id): id is string => typeof id === 'string')),
    ];
  }
  if (isObject(raw.review)) {
    for (const [id, r] of Object.entries(raw.review)) {
      if (isObject(r) && isCount(r.due) && typeof r.interval === 'number' && r.interval >= 0) {
        prefs.review[id] = { due: r.due, interval: r.interval };
      }
    }
  }
  if (isObject(raw.recog)) {
    for (const [id, r] of Object.entries(raw.recog)) {
      if (isObject(r) && isCount(r.right) && isCount(r.wrong)) {
        prefs.recog[id] = { right: r.right, wrong: r.wrong };
      }
    }
  }
  if (isObject(raw.knowledge)) {
    for (const [id, k] of Object.entries(raw.knowledge)) {
      if (KNOWLEDGE_LEVELS.includes(k as Knowledge)) prefs.knowledge[id] = k as Knowledge;
    }
  }
  if (isObject(raw.times)) {
    for (const [id, times] of Object.entries(raw.times)) {
      if (!Array.isArray(times)) continue;
      const valid = times
        .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0)
        .map(Math.round)
        .slice(-MAX_TIMES_PER_CASE);
      if (valid.length) prefs.times[id] = valid;
    }
  }
  return prefs;
}

/** Combina dos versiones (sincronización). Gana `preferred` en lo que choque. */
export function mergeAlgPrefs(other: AlgPrefs, preferred: AlgPrefs): AlgPrefs {
  const custom: Record<string, string[]> = { ...other.custom };
  for (const [id, algs] of Object.entries(preferred.custom)) {
    custom[id] = [...new Set([...(custom[id] ?? []), ...algs])].slice(0, MAX_CUSTOM_PER_CASE);
  }
  return {
    favorites: { ...other.favorites, ...preferred.favorites },
    custom,
    selected: [...preferred.selected],
    times: { ...other.times, ...preferred.times },
    knowledge: { ...other.knowledge, ...preferred.knowledge },
    review: { ...other.review, ...preferred.review },
    recog: { ...other.recog, ...preferred.recog },
  };
}

// ---------- Algoritmos de un caso ----------

export interface CaseAlg {
  alg: string;
  /** Lo añadió el usuario. */
  custom: boolean;
}

export function caseAlgs(c: AlgCase, prefs: AlgPrefs): CaseAlg[] {
  return [
    ...c.algs.map((alg) => ({ alg, custom: false })),
    ...(prefs.custom[c.id] ?? []).map((alg) => ({ alg, custom: true })),
  ];
}

/** El favorito del usuario si sigue en la lista; si no, el principal. */
export function favoriteAlg(c: AlgCase, prefs: AlgPrefs): string {
  const fav = prefs.favorites[c.id];
  return fav && caseAlgs(c, prefs).some((a) => a.alg === fav) ? fav : c.algs[0]!;
}

const SIGNATURE: Record<AlgSet, (s: ReturnType<typeof caseState>) => string> = {
  f2l: f2lSignature,
  oll: ollSignature,
  pll: pllSignature,
};

/** Normaliza la escritura: espacios, apóstrofes tipográficos y `2'` → `2`. */
export function cleanAlg(alg: string): string {
  return alg
    .replace(/[’‘´`]/g, "'")
    .replace(/2'/g, '2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clave de un algoritmo: reescrito solo con giros de caras, así `r U r'` y
 * `L F L'` (o `y R…` y `B…`) cuentan como el mismo. La usa también el servidor.
 */
export function algKey(alg: string): string {
  return toFaceTurns(cleanAlg(alg));
}

/** El algoritmo de la lista del caso que hace los mismos giros que `alg` (o `null`). */
export function equivalentAlg(c: AlgCase, alg: string, prefs: AlgPrefs): string | null {
  let norm: string;
  try {
    norm = algKey(alg);
  } catch {
    return null;
  }
  return caseAlgs(c, prefs).find((a) => toFaceTurns(a.alg) === norm)?.alg ?? null;
}

/**
 * Comprueba que `alg` resuelve el caso `c` (con cualquier AUF antes o después).
 * Devuelve un mensaje de error o `null` si es válido.
 */
export function validateAlg(
  c: AlgCase,
  alg: string,
  prefs: AlgPrefs,
  /**
   * Admitir otra forma de escribir un algoritmo que ya está (mismos giros,
   * p. ej. con `r` o rotaciones). La app lo permite en "mis algoritmos"; la
   * comunidad no, porque allí se agrupan y se puntúan por giros.
   */
  { allowRewrite = false }: { allowRewrite?: boolean } = {},
): string | null {
  const clean = cleanAlg(alg);
  if (!clean) return 'Escribe un algoritmo.';
  if (clean.length > MAX_ALG_LENGTH) return 'El algoritmo es demasiado largo.';
  let state;
  try {
    if (tokenize(clean).length === 0) return 'Escribe un algoritmo.';
    state = caseState(clean);
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  const solved = createCube(3);
  if (c.set === 'f2l' && !isRestOfF2LSolved(state)) {
    return 'Ese algoritmo rompe la cruz u otra ranura de F2L (debe insertar el par en la ranura frontal derecha).';
  }
  if (c.set !== 'f2l' && !isF2LSolved(state)) {
    return 'Ese algoritmo rompe las dos primeras capas.';
  }
  if (c.set === 'pll' && ollSignature(state) !== ollSignature(solved)) {
    return 'Ese algoritmo cambia la orientación de la última capa; no es un PLL.';
  }
  const sig = SIGNATURE[c.set];
  if (sig(state) !== sig(caseState(c.algs[0]!))) return 'Ese algoritmo resuelve otro caso.';
  const norm = toFaceTurns(clean);
  const twins = caseAlgs(c, prefs).filter((a) => toFaceTurns(a.alg) === norm);
  if (twins.some((a) => cleanAlg(a.alg) === clean)) return 'Ese algoritmo ya está en la lista.';
  if (twins.length && !allowRewrite) {
    // Escrito distinto pero con los mismos giros (r = L x, M = R L' x', rotaciones…)
    return `Ya está en la lista como "${twins[0]!.alg}": hace exactamente los mismos giros, solo que escrito de otra forma.`;
  }
  if ((prefs.custom[c.id]?.length ?? 0) >= MAX_CUSTOM_PER_CASE) {
    return `Como máximo ${MAX_CUSTOM_PER_CASE} algoritmos propios por caso.`;
  }
  return null;
}

// ---------- Práctica ----------

export type Rng = () => number;

const AUF = ['', 'U', 'U2', "U'"];

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

/**
 * Scramble que deja el cubo en el caso `c` (aplicado con la última capa arriba
 * y la ranura de F2L delante a la derecha). Solo usa giros de caras y añade
 * AUF aleatorios antes y después, para no practicar siempre la misma vista.
 */
export function setupScramble(c: AlgCase, rng: Rng = Math.random): string {
  const source = pick(c.algs, rng);
  const pre = pick(AUF, rng);
  const post = pick(AUF, rng);
  return toFaceTurns(`${pre} ${invertAlgorithm(toFaceTurns(source))} ${post}`);
}

/** Siguiente caso al azar, sin repetir el anterior si hay más de uno. */
export function pickNextCase(
  ids: readonly string[],
  lastId: string | null,
  rng: Rng = Math.random,
  weight: (id: string) => number = () => 1,
): string | null {
  if (ids.length === 0) return null;
  const pool = ids.length > 1 ? ids.filter((id) => id !== lastId) : ids;
  // Ruleta ponderada: los casos con más peso salen más a menudo
  const weights = pool.map((id) => Math.max(0, weight(id)));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return pick(pool, rng);
  let r = rng() * total;
  for (let k = 0; k < pool.length; k++) {
    r -= weights[k]!;
    if (r < 0) return pool[k]!;
  }
  return pool[pool.length - 1]!;
}

/** Puntúa un caso; `null` lo deja sin puntuar. */
/**
 * Puntúa un caso (`null` lo deja sin puntuar) y programa su próximo repaso
 * (repetición espaciada). `now` se pasa para poder testearlo.
 */
export function setKnowledge(
  prefs: AlgPrefs,
  caseId: string,
  level: Knowledge | null,
  now: number = Date.now(),
): void {
  if (level) {
    prefs.knowledge[caseId] = level;
    prefs.review[caseId] = nextReview(prefs.review[caseId], level, now);
  } else {
    delete prefs.knowledge[caseId];
    delete prefs.review[caseId];
  }
}

// ---------- Repetición espaciada ----------

export const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INTERVAL_DAYS = 60;

/**
 * Próximo repaso según lo bien que se sabe (versión simple de SM-2):
 * - Mal: hoy mismo (intervalo 0).
 * - Medio: el intervalo crece poco (mínimo 1 día).
 * - Bien: el intervalo se multiplica por 2.5 (mínimo 2 días).
 */
export function nextReview(prev: Review | undefined, level: Knowledge, now: number): Review {
  const last = prev?.interval ?? 0;
  const interval =
    level === 'bad'
      ? 0
      : level === 'medium'
        ? Math.max(1, Math.round(last * 1.2))
        : Math.max(2, Math.round(last * 2.5));
  const capped = Math.min(interval, MAX_INTERVAL_DAYS);
  return { interval: capped, due: now + capped * DAY_MS };
}

/** Casos puntuados cuyo repaso ya toca (los más atrasados primero). */
export function dueCases(prefs: AlgPrefs, ids: readonly string[], now: number = Date.now()) {
  return ids
    .filter((id) => prefs.review[id] && prefs.review[id].due <= now)
    .sort((a, b) => prefs.review[a]!.due - prefs.review[b]!.due);
}

/** Texto corto de cuándo toca el próximo repaso. */
export function reviewLabel(review: Review | undefined, now: number = Date.now()): string {
  if (!review) return '';
  const days = Math.ceil((review.due - now) / DAY_MS);
  if (days <= 0) return 'Repasar hoy';
  if (days === 1) return 'Repasar mañana';
  return `Repasar en ${days} días`;
}

// ---------- Puntuación sugerida por los tiempos ----------

/** Umbrales (ms) de la media reciente para sugerir "bien" y "mal" en cada grupo. */
export const SPEED_THRESHOLDS: Record<AlgSet, { good: number; bad: number }> = {
  f2l: { good: 2500, bad: 5000 },
  oll: { good: 2000, bad: 4000 },
  pll: { good: 2500, bad: 4500 },
};
const MIN_ATTEMPTS_FOR_SUGGESTION = 5;

/**
 * Puntuación que sugieren los últimos tiempos de práctica (media de los 5
 * últimos), o `null` si aún no hay suficientes intentos.
 */
export function suggestedKnowledge(prefs: AlgPrefs, c: AlgCase): Knowledge | null {
  const times = prefs.times[c.id] ?? [];
  if (times.length < MIN_ATTEMPTS_FOR_SUGGESTION) return null;
  const recent = times.slice(-MIN_ATTEMPTS_FOR_SUGGESTION);
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const { good, bad } = SPEED_THRESHOLDS[c.set];
  return mean <= good ? 'good' : mean >= bad ? 'bad' : 'medium';
}

// ---------- Reconocimiento ----------

/**
 * Opciones para el modo reconocimiento: el caso correcto y `count - 1`
 * distractores, prefiriendo casos del mismo grupo (son los que se confunden).
 */
export function recognitionChoices(
  correct: AlgCase,
  pool: readonly AlgCase[],
  count = 4,
  rng: Rng = Math.random,
): AlgCase[] {
  const others = pool.filter((c) => c.id !== correct.id);
  const shuffle = <T>(items: T[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [items[i], items[j]] = [items[j]!, items[i]!];
    }
    return items;
  };
  const sameGroup = shuffle(others.filter((c) => c.group === correct.group));
  const rest = shuffle(others.filter((c) => c.group !== correct.group));
  const distractors = [...sameGroup, ...rest].slice(0, count - 1);
  return shuffle([correct, ...distractors]);
}

export function recordRecognition(prefs: AlgPrefs, caseId: string, right: boolean): void {
  const stats = prefs.recog[caseId] ?? { right: 0, wrong: 0 };
  if (right) stats.right++;
  else stats.wrong++;
  prefs.recog[caseId] = stats;
}

/** Porcentaje de aciertos al reconocer el caso, o `null` si nunca se intentó. */
export function recognitionRate(prefs: AlgPrefs, caseId: string): number | null {
  const s = prefs.recog[caseId];
  if (!s || s.right + s.wrong === 0) return null;
  return Math.round((s.right / (s.right + s.wrong)) * 100);
}

// ---------- Rutas de aprendizaje ----------

export interface LearningPath {
  id: string;
  set: AlgSet;
  name: string;
  description: string;
  caseIds: string[];
}

const range = (set: AlgSet, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${set}-${from + i}`);

export const LEARNING_PATHS: readonly LearningPath[] = [
  {
    id: 'f2l-basic',
    set: 'f2l',
    name: 'F2L básicos',
    description: 'Las 4 inserciones directas: la base de todo el F2L.',
    caseIds: range('f2l', 1, 4),
  },
  {
    id: 'oll-2look',
    set: 'oll',
    name: '2-look OLL',
    description:
      'Orientar en dos pasos: primero la cruz (45 línea, 44 L; el punto = 45 + 44) y luego las esquinas con los 7 OCLL.',
    caseIds: ['oll-45', 'oll-44', ...range('oll', 21, 27)],
  },
  {
    id: 'oll-ocll',
    set: 'oll',
    name: 'OCLL',
    description: 'Los 7 casos con la cruz hecha (21 a 27). Sune y Antisune son los más frecuentes.',
    caseIds: range('oll', 21, 27),
  },
  {
    id: 'pll-2look',
    set: 'pll',
    name: '2-look PLL',
    description: 'Esquinas con T (adyacentes) o Y (diagonal) y después aristas con Ua, Ub, H o Z.',
    caseIds: ['pll-T', 'pll-Y', 'pll-Ua', 'pll-Ub', 'pll-H', 'pll-Z'],
  },
  {
    id: 'pll-easy',
    set: 'pll',
    name: 'PLL fáciles primero',
    description: 'Los PLL más cortos y frecuentes para empezar el PLL completo.',
    caseIds: [
      'pll-Ua',
      'pll-Ub',
      'pll-H',
      'pll-Z',
      'pll-T',
      'pll-Jb',
      'pll-Ja',
      'pll-Aa',
      'pll-Ab',
    ],
  },
];

export type KnowledgeFilter = Knowledge | 'none';

export function knowledgeOf(prefs: AlgPrefs, caseId: string): KnowledgeFilter {
  return prefs.knowledge[caseId] ?? 'none';
}

/** Cuántos casos hay en cada nivel. */
export function knowledgeSummary(
  prefs: AlgPrefs,
  ids: readonly string[],
): Record<KnowledgeFilter, number> {
  const out: Record<KnowledgeFilter, number> = { good: 0, medium: 0, bad: 0, none: 0 };
  for (const id of ids) out[knowledgeOf(prefs, id)]++;
  return out;
}

/**
 * Peso de un caso en la práctica: lo que se sabe mal sale 3 veces más que lo
 * que se sabe bien; lo no puntuado, como "medio".
 */
export function practiceWeight(prefs: AlgPrefs, caseId: string): number {
  const level = knowledgeOf(prefs, caseId);
  return level === 'bad' ? 3 : level === 'good' ? 1 : 2;
}

export function recordTime(prefs: AlgPrefs, caseId: string, ms: number): void {
  const times = [...(prefs.times[caseId] ?? []), Math.round(ms)];
  prefs.times[caseId] = times.slice(-MAX_TIMES_PER_CASE);
}

export interface CaseStats {
  count: number;
  best: number | null;
  /** Media de los últimos 12 intentos (o los que haya). */
  recentMean: number | null;
}

export function caseStats(prefs: AlgPrefs, caseId: string): CaseStats {
  const times = prefs.times[caseId] ?? [];
  if (times.length === 0) return { count: 0, best: null, recentMean: null };
  const recent = times.slice(-12);
  return {
    count: times.length,
    best: Math.min(...times),
    recentMean: Math.round(recent.reduce((a, b) => a + b, 0) / recent.length),
  };
}
