import { describe, expect, it } from 'vitest';
import { f2lSignature, ollSignature, pllSignature } from '../src/algorithms/cases';
import { ALG_CASES, type AlgCase } from '../src/algorithms/cfop';
import {
  caseAlgs,
  caseStats,
  cleanAlg,
  createAlgPrefs,
  DAY_MS,
  dueCases,
  favoriteAlg,
  knowledgeOf,
  LEARNING_PATHS,
  nextReview,
  recognitionChoices,
  recognitionRate,
  recordRecognition,
  reviewLabel,
  suggestedKnowledge,
  knowledgeSummary,
  mergeAlgPrefs,
  parseAlgPrefs,
  pickNextCase,
  practiceWeight,
  recordTime,
  setKnowledge,
  setupScramble,
  validateAlg,
  equivalentAlg,
} from '../src/algorithms/trainer';
import { applyAlgorithm, createCube } from '../src/cube/cube';
import { caseState } from '../src/algorithms/cases';
import { createDefaultData, parseAppData } from '../src/storage/sessions';

const find = (id: string): AlgCase =>
  Object.values(ALG_CASES)
    .flat()
    .find((c) => c.id === id)!;

/** Generador pseudoaleatorio reproducible. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

describe('setupScramble', () => {
  const signature = { f2l: f2lSignature, oll: ollSignature, pll: pllSignature };

  it('deja el cubo en el caso pedido usando solo giros de caras', () => {
    const rng = seeded(7);
    for (const set of Object.values(ALG_CASES)) {
      for (const c of set) {
        const setup = setupScramble(c, rng);
        expect(setup, c.id).toMatch(/^([URFDLB]['2]? ?)+$/);
        const state = applyAlgorithm(createCube(3), setup);
        const sig = signature[c.set];
        expect(sig(state), c.id).toBe(sig(caseState(c.algs[0]!)));
      }
    }
  });
});

describe('validateAlg', () => {
  const sune = find('oll-27');
  const prefs = createAlgPrefs();

  it('acepta otra forma de resolver el caso (con AUF y rotaciones)', () => {
    expect(validateAlg(sune, "y R U R' U R U2 R'", prefs)).toBeNull(); // con rotación
    // y2 L… es el mismo Sune tras la rotación: se detecta como repetido
    expect(validateAlg(sune, "y2 L U L' U L U2 L'", prefs)).toMatch(/ya está/i);
    expect(validateAlg(sune, "U R U R' U R U2 R' U'", prefs)).toBeNull();
  });

  it('rechaza algoritmos de otro caso, rotos o repetidos', () => {
    expect(validateAlg(sune, "R U2 R' U' R U' R'", prefs)).toMatch(/otro caso/);
    expect(validateAlg(sune, 'R U X', prefs)).toMatch(/no reconocido/);
    expect(validateAlg(sune, "R U R'", prefs)).toMatch(/rompe/);
    expect(validateAlg(sune, "R U R' U R U2 R'", prefs)).toMatch(/ya está/i);
    expect(validateAlg(sune, '   ', prefs)).toMatch(/Escribe/);
  });

  it('limpia apóstrofes tipográficos y espacios', () => {
    expect(cleanAlg("  R U R’ U  R U2' R' ")).toBe("R U R' U R U2 R'");
  });
});

describe('preferencias', () => {
  it('el favorito vuelve al principal si se borra el algoritmo propio', () => {
    const c = find('pll-T');
    const prefs = createAlgPrefs();
    prefs.custom[c.id] = ["R U R' U' R' F R2 U' R' U' R U R' F' U2 U2"];
    prefs.favorites[c.id] = prefs.custom[c.id]![0]!;
    expect(favoriteAlg(c, prefs)).toBe(prefs.custom[c.id]![0]);
    expect(caseAlgs(c, prefs).at(-1)).toEqual({ alg: prefs.custom[c.id]![0], custom: true });
    delete prefs.custom[c.id];
    expect(favoriteAlg(c, prefs)).toBe(c.algs[0]);
  });

  it('se guardan en los datos y descartan valores inválidos', () => {
    const data = createDefaultData();
    data.algs.favorites['oll-27'] = "R U R' U R U2 R'";
    data.algs.selected = ['oll-27', 'oll-27', 'pll-T'];
    recordTime(data.algs, 'pll-T', 1234.6);
    const parsed = parseAppData({
      ...JSON.parse(JSON.stringify(data)),
      algs: { ...data.algs, times: { 'pll-T': [1235, 'x', -1], bad: 'no' } },
    });
    expect(parsed.algs.favorites['oll-27']).toBe("R U R' U R U2 R'");
    expect(parsed.algs.selected).toEqual(['oll-27', 'pll-T']);
    expect(parsed.algs.times).toEqual({ 'pll-T': [1235] });
    // Datos antiguos sin `algs`
    const { algs: _omit, ...old } = data;
    void _omit;
    expect(parseAppData(old).algs).toEqual(createAlgPrefs());
    expect(parseAlgPrefs('basura')).toEqual(createAlgPrefs());
  });

  it('al combinar une algoritmos propios y prefiere los cambios locales', () => {
    const remote = createAlgPrefs();
    remote.custom['oll-1'] = ['A'];
    remote.favorites['oll-1'] = 'A';
    remote.times['oll-1'] = [1000];
    const local = createAlgPrefs();
    local.custom['oll-1'] = ['B'];
    local.favorites['oll-1'] = 'B';
    local.selected = ['oll-1'];
    const merged = mergeAlgPrefs(remote, local);
    expect(merged.custom['oll-1']).toEqual(['A', 'B']);
    expect(merged.favorites['oll-1']).toBe('B');
    expect(merged.times['oll-1']).toEqual([1000]);
    expect(merged.selected).toEqual(['oll-1']);
  });
});

describe('práctica', () => {
  it('no repite el caso anterior si hay más de uno', () => {
    const rng = seeded(3);
    let last: string | null = null;
    for (let i = 0; i < 50; i++) {
      const next: string | null = pickNextCase(['a', 'b', 'c'], last, rng);
      expect(next).not.toBe(last);
      last = next;
    }
    expect(pickNextCase(['a'], 'a')).toBe('a');
    expect(pickNextCase([], null)).toBeNull();
  });

  it('calcula mejor tiempo y media reciente, y limita el historial', () => {
    const prefs = createAlgPrefs();
    expect(caseStats(prefs, 'x')).toEqual({ count: 0, best: null, recentMean: null });
    for (let i = 1; i <= 60; i++) recordTime(prefs, 'x', i * 100);
    const stats = caseStats(prefs, 'x');
    expect(stats.count).toBe(50);
    expect(stats.best).toBe(1100);
    expect(stats.recentMean).toBe(Math.round((4900 + 6000) / 2));
  });
});

describe('puntuación (bien / medio / mal)', () => {
  it('se guarda, se borra y se resume por nivel', () => {
    const prefs = createAlgPrefs();
    setKnowledge(prefs, 'a', 'good');
    setKnowledge(prefs, 'b', 'bad');
    setKnowledge(prefs, 'c', 'medium');
    setKnowledge(prefs, 'c', null);
    expect(knowledgeOf(prefs, 'c')).toBe('none');
    expect(knowledgeSummary(prefs, ['a', 'b', 'c', 'd'])).toEqual({
      good: 1,
      medium: 0,
      bad: 1,
      none: 2,
    });
  });

  it('sobrevive a guardar/cargar y descarta niveles inválidos', () => {
    const parsed = parseAlgPrefs({ knowledge: { a: 'good', b: 'excelente', c: 'bad' } });
    expect(parsed.knowledge).toEqual({ a: 'good', c: 'bad' });
  });

  it('al combinar gana la puntuación local y se conservan las demás', () => {
    const remote = createAlgPrefs();
    remote.knowledge = { a: 'bad', b: 'good' };
    const local = createAlgPrefs();
    local.knowledge = { a: 'good' };
    expect(mergeAlgPrefs(remote, local).knowledge).toEqual({ a: 'good', b: 'good' });
  });

  it('en la práctica lo que va mal sale más que lo que va bien', () => {
    const prefs = createAlgPrefs();
    setKnowledge(prefs, 'mal', 'bad');
    setKnowledge(prefs, 'bien', 'good');
    const rng = seeded(11);
    const count = { mal: 0, bien: 0 };
    for (let i = 0; i < 4000; i++) {
      const id = pickNextCase(['mal', 'bien'], null, rng, (c) => practiceWeight(prefs, c));
      count[id as 'mal' | 'bien']++;
    }
    // Pesos 3:1 → ~75 % / 25 %
    expect(count.mal / 4000).toBeGreaterThan(0.7);
    expect(count.mal / 4000).toBeLessThan(0.8);
    expect(practiceWeight(prefs, 'sin-puntuar')).toBe(2);
  });
});

describe('repetición espaciada', () => {
  const now = 1_000_000_000_000;

  it('Mal vuelve hoy, Medio crece poco y Bien se espacia cada vez más', () => {
    expect(nextReview(undefined, 'bad', now)).toEqual({ interval: 0, due: now });
    expect(nextReview(undefined, 'medium', now).interval).toBe(1);
    const first = nextReview(undefined, 'good', now);
    expect(first.interval).toBe(2);
    const second = nextReview(first, 'good', now);
    expect(second.interval).toBe(5);
    expect(nextReview(second, 'good', now).interval).toBe(13);
    expect(nextReview({ interval: 50, due: now }, 'good', now).interval).toBe(60); // tope
    expect(nextReview(second, 'bad', now).interval).toBe(0);
  });

  it('puntuar programa el repaso y "Repaso de hoy" lista los atrasados primero', () => {
    const prefs = createAlgPrefs();
    setKnowledge(prefs, 'a', 'bad', now); // hoy
    setKnowledge(prefs, 'b', 'good', now - 10 * DAY_MS); // tocaba hace 8 días
    setKnowledge(prefs, 'c', 'good', now); // dentro de 2 días
    expect(dueCases(prefs, ['a', 'b', 'c', 'd'], now)).toEqual(['b', 'a']);
    expect(reviewLabel(prefs.review.c, now)).toBe('Repasar en 2 días');
    expect(reviewLabel(prefs.review.a, now)).toBe('Repasar hoy');
    setKnowledge(prefs, 'a', null, now);
    expect(prefs.review.a).toBeUndefined();
  });

  it('se guarda y se combina', () => {
    const parsed = parseAlgPrefs({
      review: { a: { due: 5, interval: 2 }, b: { due: 'x', interval: 1 } },
      recog: { a: { right: 3, wrong: 1 }, b: { right: -1, wrong: 0 } },
    });
    expect(parsed.review).toEqual({ a: { due: 5, interval: 2 } });
    expect(parsed.recog).toEqual({ a: { right: 3, wrong: 1 } });
  });
});

describe('puntuación sugerida por los tiempos', () => {
  const tperm = find('pll-T');

  it('necesita 5 intentos y usa los umbrales del grupo', () => {
    const prefs = createAlgPrefs();
    for (let i = 0; i < 4; i++) recordTime(prefs, tperm.id, 1500);
    expect(suggestedKnowledge(prefs, tperm)).toBeNull();
    recordTime(prefs, tperm.id, 1500);
    expect(suggestedKnowledge(prefs, tperm)).toBe('good');
    for (let i = 0; i < 5; i++) recordTime(prefs, tperm.id, 3500);
    expect(suggestedKnowledge(prefs, tperm)).toBe('medium');
    for (let i = 0; i < 5; i++) recordTime(prefs, tperm.id, 6000);
    expect(suggestedKnowledge(prefs, tperm)).toBe('bad');
  });
});

describe('reconocimiento', () => {
  it('da 4 opciones distintas con la correcta, priorizando su grupo', () => {
    const rng = seeded(5);
    const ga = find('pll-Ga');
    for (let i = 0; i < 20; i++) {
      const options = recognitionChoices(ga, ALG_CASES.pll, 4, rng);
      expect(options).toHaveLength(4);
      expect(new Set(options.map((o) => o.id)).size).toBe(4);
      expect(options).toContain(ga);
      // Los otros 3 G-perms son los distractores
      expect(options.every((o) => o.group === 'G')).toBe(true);
    }
    expect(recognitionChoices(ga, [ga, find('pll-T')], 4, rng)).toHaveLength(2);
  });

  it('cuenta aciertos y fallos', () => {
    const prefs = createAlgPrefs();
    expect(recognitionRate(prefs, 'x')).toBeNull();
    recordRecognition(prefs, 'x', true);
    recordRecognition(prefs, 'x', true);
    recordRecognition(prefs, 'x', false);
    expect(recognitionRate(prefs, 'x')).toBe(67);
  });
});

describe('rutas de aprendizaje', () => {
  it('solo contienen casos que existen en su grupo', () => {
    for (const path of LEARNING_PATHS) {
      const ids = new Set(ALG_CASES[path.set].map((c) => c.id));
      for (const id of path.caseIds) expect(ids.has(id), `${path.id}: ${id}`).toBe(true);
      expect(new Set(path.caseIds).size).toBe(path.caseIds.length);
    }
  });
});

describe('validateAlg con algoritmos equivalentes', () => {
  it('explica con cuál coincide si está escrito de otra forma', () => {
    const c = Object.values(ALG_CASES)
      .flat()
      .find((x) => x.id === 'oll-24')!;
    const prefs = createAlgPrefs();
    expect(validateAlg(c, c.algs[0]!, prefs)).toBe('Ese algoritmo ya está en la lista.');
    const msg = validateAlg(c, "r U R' U' L' U R U' x'", prefs);
    expect(msg).toContain(`Ya está en la lista como "${c.algs[0]}"`);
    expect(equivalentAlg(c, "r U R' U' L' U R U' x'", prefs)).toBe(c.algs[0]);
    // En "mis algoritmos" se puede guardar con otra escritura; el texto idéntico, no
    expect(validateAlg(c, "r U R' U' L' U R U' x'", prefs, { allowRewrite: true })).toBeNull();
    expect(validateAlg(c, c.algs[0]!, prefs, { allowRewrite: true })).toMatch(/ya está/i);
    prefs.custom[c.id] = ["r U R' U' L' U R U' x'"];
    expect(validateAlg(c, "r U R' U' L' U R U' x'", prefs, { allowRewrite: true })).toMatch(
      /ya está/i,
    );
  });
});
