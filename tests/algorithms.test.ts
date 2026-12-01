import { describe, expect, it } from 'vitest';
import {
  applyAlgorithm,
  createCube,
  invertAlgorithm,
  isSolved,
  parseMove,
  type CubeState,
} from '../src/cube/cube';
import {
  caseState,
  centersHome,
  f2lGroup,
  f2lSignature,
  isF2LSolved,
  isRestOfF2LSolved,
  ollSignature,
  pllSignature,
  topLayerMoves,
  type F2LGroup,
} from '../src/algorithms/cases';
import { ALG_CASES, type AlgCase } from '../src/algorithms/cfop';
import { toFaceTurns } from '../src/algorithms/normalize';

const solved = createCube(3);

describe('notación extendida del simulador', () => {
  it('interpreta wide en minúscula, slices y rotaciones', () => {
    expect(parseMove("r'")).toEqual({ face: 'R', depth: 2, turns: 3 });
    expect(parseMove('M2')).toMatchObject({ face: 'L', turns: 2, start: 2 });
    expect(parseMove('y')).toMatchObject({ face: 'U', turns: 1, depth: Infinity });
  });

  it("M = r R' y x = R M' L'", () => {
    const viaSlice = applyAlgorithm(solved, 'M R U');
    const viaWide = applyAlgorithm(solved, "r' R R U");
    expect(viaSlice).toEqual(viaWide);
    expect(applyAlgorithm(solved, 'x U')).toEqual(applyAlgorithm(solved, "R M' L' U"));
  });

  it('ignora paréntesis e invierte algoritmos', () => {
    const alg = "(R U R' U') M2 x";
    expect(invertAlgorithm(alg)).toBe("x' M2 U R U' R'");
    expect(isSolved(applyAlgorithm(applyAlgorithm(solved, alg), invertAlgorithm(alg)))).toBe(true);
  });
});

function forEachAlg(cases: readonly AlgCase[], fn: (c: AlgCase, alg: string) => void) {
  for (const c of cases) for (const alg of c.algs) fn(c, alg);
}

function distinctCases(cases: readonly AlgCase[], signature: (s: CubeState) => string) {
  const sigs = new Map<string, string>();
  for (const c of cases) {
    const own = new Set(c.algs.map((alg) => signature(caseState(alg))));
    // Todas las alternativas de un caso resuelven el mismo caso
    expect(own.size, `${c.id}: alternativas distintas`).toBe(1);
    const sig = [...own][0]!;
    expect(sigs.get(sig), `${c.id} repite un caso`).toBeUndefined();
    sigs.set(sig, c.id);
  }
  expect(sigs.has(signature(solved))).toBe(false);
  return sigs.size;
}

/** Piezas de la capa U con el color U mirando arriba. */
function orientedTop(state: CubeState) {
  const up = state.stickers.filter(
    (st) => st.pos[1] === 2 && st.normal[1] === 1 && st.color === 'U',
  );
  const isEdge = (p: number[]) => (p[0] === 0) !== (p[2] === 0);
  const isCorner = (p: number[]) => p[0] !== 0 && p[2] !== 0;
  return {
    edges: up.filter((st) => isEdge(st.pos)).length,
    corners: up.filter((st) => isCorner(st.pos)).length,
  };
}

describe('OLL', () => {
  const cases = ALG_CASES.oll;

  it('tiene los 57 casos, numerados del 1 al 57', () => {
    expect(cases.map((c) => c.name)).toEqual(Array.from({ length: 57 }, (_, i) => String(i + 1)));
  });

  it('cada algoritmo conserva F2L y no deja el cubo rotado', () => {
    forEachAlg(cases, (c, alg) => {
      const s = caseState(alg);
      expect(centersHome(s), c.id).toBe(true);
      expect(isF2LSolved(s), c.id).toBe(true);
      expect(isSolved(applyAlgorithm(s, alg))).toBe(true);
    });
  });

  it('cubre los 57 casos de orientación sin repetir', () => {
    expect(distinctCases(cases, ollSignature)).toBe(57);
  });

  it('cada número coincide con su patrón (aristas y esquinas orientadas)', () => {
    const dots = [1, 2, 3, 4, 17, 18, 19, 20];
    const crosses = [21, 22, 23, 24, 25, 26, 27];
    const allCorners = [20, 28, 57];
    for (const c of cases) {
      const n = Number(c.name);
      const { edges, corners } = orientedTop(caseState(c.algs[0]!));
      const expectedEdges = dots.includes(n) ? 0 : crosses.includes(n) ? 4 : 2;
      expect(edges, `OLL ${n}: aristas`).toBe(expectedEdges);
      expect(corners === 4, `OLL ${n}: esquinas`).toBe(allCorners.includes(n));
    }
  });
});

describe('PLL', () => {
  const cases = ALG_CASES.pll;

  it('cada algoritmo conserva F2L y la orientación', () => {
    forEachAlg(cases, (c, alg) => {
      const s = caseState(alg);
      expect(centersHome(s), c.id).toBe(true);
      expect(isF2LSolved(s), c.id).toBe(true);
      expect(ollSignature(s), c.id).toBe(ollSignature(solved));
    });
  });

  it('cubre los 21 casos de permutación sin repetir', () => {
    expect(cases).toHaveLength(21);
    expect(distinctCases(cases, pllSignature)).toBe(21);
  });

  it('los grupos "solo esquinas" y "solo aristas" son correctos', () => {
    const isEdge = ([x, z]: [number, number]) => (x === 1) !== (z === 1);
    for (const c of cases) {
      const moved = topLayerMoves(c.algs[0]!);
      const edges = moved.filter((m) => isEdge(m.from)).length;
      const corners = moved.length - edges;
      expect(corners === 0, `${c.name} solo aristas`).toBe(c.group === 'Solo aristas');
      expect(edges === 0, `${c.name} solo esquinas`).toBe(c.group === 'Solo esquinas');
    }
  });

  it('el algoritmo principal no incluye un AUF de más (las flechas muestran el mínimo)', () => {
    for (const c of cases) {
      const alg = c.algs[0]!;
      const base = topLayerMoves(alg).length;
      for (const auf of ['U', 'U2', "U'"]) {
        expect(topLayerMoves(`${alg} ${auf}`).length, `${c.id} + ${auf}`).toBeGreaterThanOrEqual(
          base,
        );
      }
    }
  });

  it('las flechas de la H-perm intercambian aristas opuestas', () => {
    const moves = topLayerMoves(ALG_CASES.pll.find((c) => c.name === 'H')!.algs[0]!);
    expect(moves).toHaveLength(4);
    for (const { from, to } of moves) {
      expect(to).toEqual([2 - from[0], 2 - from[1]]);
    }
  });
});

describe('F2L', () => {
  const cases = ALG_CASES.f2l;

  it('cada algoritmo inserta el par FR sin romper la cruz ni las otras ranuras', () => {
    forEachAlg(cases, (c, alg) => {
      const s = caseState(alg);
      expect(centersHome(s), c.id).toBe(true);
      expect(isRestOfF2LSolved(s), c.id).toBe(true);
    });
  });

  it('cubre los 41 casos sin repetir', () => {
    expect(cases).toHaveLength(41);
    expect(distinctCases(cases, f2lSignature)).toBe(41);
  });

  it('el grupo de cada caso coincide con dónde están las piezas', () => {
    const groupName: Record<F2LGroup, string> = {
      'both-top': 'Esquina y arista arriba',
      'edge-top': 'Esquina en la ranura',
      'corner-top': 'Arista en la ranura',
      'both-slot': 'Par en la ranura',
    };
    for (const c of cases) {
      expect(groupName[f2lGroup(caseState(c.algs[0]!))], c.id).toBe(c.group);
    }
  });
});

describe('toFaceTurns', () => {
  it('reescribe wide, slices y rotaciones sin cambiar el resultado', () => {
    for (const alg of [
      "r U R' U' r' F R F'",
      'M2 U M2 U2 M2 U M2',
      "x R' U R' D2 R U' R' D2 R2 x'",
      "S R U R' U' S'",
      "E2 u d'",
      "y R U R' y'",
      "z U R U' R' z'",
    ]) {
      expect(toFaceTurns(alg)).not.toMatch(/[xyzMESrufdlbw]/);
      expect(applyAlgorithm(solved, toFaceTurns(alg))).toEqual(applyAlgorithm(solved, alg));
    }
  });

  it('las rotaciones solo renombran caras', () => {
    // Tras y, en la posición R queda el centro que estaba en B
    expect(toFaceTurns("y R U R'")).toBe("B U B'");
    expect(toFaceTurns("y' R U R'")).toBe("F U F'");
    expect(toFaceTurns('x U')).toBe('F');
    expect(toFaceTurns("r U r'")).toBe("L F L'");
  });

  it('cancela giros consecutivos de la misma cara', () => {
    expect(toFaceTurns("R R' U U")).toBe('U2');
  });

  it('todos los algoritmos de la lista se pueden reescribir', () => {
    for (const set of Object.values(ALG_CASES)) {
      forEachAlg(set, (c, alg) => {
        expect(caseState(toFaceTurns(alg)), c.id).toEqual(caseState(alg));
      });
    }
  });
});
