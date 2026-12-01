/**
 * Algoritmos de CFOP (método Fridrich): F2L (41 casos), OLL (57) y PLL (21).
 *
 * Todos los algoritmos de F2L insertan el par en la ranura frontal derecha
 * (FR) sin rotaciones de cubo. El primer algoritmo de cada caso es el
 * recomendado; los siguientes son alternativas. Los tests comprueban que cada
 * algoritmo resuelve su caso y que la lista cubre todos los casos posibles.
 */

export type AlgSet = 'f2l' | 'oll' | 'pll';

export interface AlgCase {
  /** Identificador estable, p. ej. `oll-27` o `pll-T`. */
  id: string;
  set: AlgSet;
  /** Número (OLL, F2L) o nombre (PLL) con que se conoce el caso. */
  name: string;
  /** Grupo de reconocimiento (p. ej. "Puntos", "Peces"…). */
  group: string;
  algs: readonly string[];
}

interface RawCase {
  name: string;
  group: string;
  algs: string[];
}

// ---------- OLL ----------

const OLL: RawCase[] = [
  {
    name: '1',
    group: 'Punto',
    algs: [
      "R U2 R2 F R F' U2 R' F R F'",
      "R U B' R B R2 U' R' F R F'",
      "R' U' F R' F' R2 U R f' U' f",
      "y' R U' R2 D' r U' r' D R2 U R'",
    ],
  },
  {
    name: '2',
    group: 'Punto',
    algs: [
      "F R U R' U' F' f R U R' U' f'",
      "r U r' U2 R U2 R' U2 r U' r'",
      "F R U R' U' S R U R' U' f'",
    ],
  },
  {
    name: '3',
    group: 'Punto',
    algs: [
      "f R U R' U' f' U' F R U R' U' F'",
      "r' R2 U R' U r U2 r' U M'",
      "y' f R U R' U' f' U' F R U R' U' F'",
      "y F U R U' R' F' U F R U R' U' F'",
    ],
  },
  {
    name: '4',
    group: 'Punto',
    algs: [
      "f R U R' U' f' U F R U R' U' F'",
      "M U' r U2 r' U' R U' R' M'",
      "y' f R U R' U' f' U F R U R' U' F'",
      "y F U R U' R' F' U' F R U R' U' F'",
    ],
  },
  {
    name: '5',
    group: 'Cuadrado',
    algs: ["r' U2 R U R' U r", "l' U2 L U L' U l"],
  },
  {
    name: '6',
    group: 'Cuadrado',
    algs: ["r U2 R' U' R U' r'", "l U2 L' U' L U' l'"],
  },
  {
    name: '7',
    group: 'Rayo',
    algs: ["r U R' U R U2 r'", "l U L' U L U2 l'", "F R' F' R U2 R U2 R'"],
  },
  {
    name: '8',
    group: 'Rayo',
    algs: ["l' U' L U' L' U2 l", "R U2 R' U2 R' F R F'"],
  },
  {
    name: '9',
    group: 'Pez',
    algs: [
      "R U R' U' R' F R2 U R' U' F'",
      "R' U' R U' R' U R' F R F' U R",
      "y R U R' U' R' F R2 U R' U' F'",
    ],
  },
  {
    name: '10',
    group: 'Pez',
    algs: ["R U R' U R' F R F' R U2 R'", "R U R' y R' F R U' R' F' R"],
  },
  {
    name: '11',
    group: 'Rayo',
    algs: ["r U R' U R' F R F' R U2 r'", "M R U R' U R U2 R' U M'", "y2 r' R2 U R' U R U2 R' U M'"],
  },
  {
    name: '12',
    group: 'Rayo',
    algs: [
      "M' R' U' R U' R' U2 R U' M",
      "F R U R' U' F' U F R U R' U' F'",
      "y' M' R' U' R U' R' U2 R U' R r'",
    ],
  },
  {
    name: '13',
    group: 'Caballo',
    algs: ["F U R U' R2 F' R U R U' R'", "r U' r' U' r U r' F' U F", "F U R U2 R' U' R U R' F'"],
  },
  {
    name: '14',
    group: 'Caballo',
    algs: ["R' F R U R' F' R F U' F'", "F' U' r' F r2 U r' U' r' F r"],
  },
  {
    name: '15',
    group: 'Caballo',
    algs: ["r' U' r R' U' R U r' U r", "l' U' l L' U' L U l' U l"],
  },
  {
    name: '16',
    group: 'Caballo',
    algs: ["r U r' R U R' U' r U' r'", "R' F R U R' U' F' R U' R' U2 R"],
  },
  {
    name: '17',
    group: 'Punto',
    algs: [
      "R U R' U R' F R F' U2 R' F R F'",
      "F R' F' R2 r' U R U' R' U' M'",
      "y2 F R' F' R2 r' U R U' R' U' M'",
    ],
  },
  {
    name: '18',
    group: 'Punto',
    algs: ["r U R' U R U2 r2 U' R U' R' U2 r", "y R U2 R2 F R F' U2 M' U R U' r'"],
  },
  {
    name: '19',
    group: 'Punto',
    algs: [
      "M U R U R' U' M' R' F R F'",
      "r' U2 R U R' U r2 U2 R' U' R U' r'",
      "r' R U R U R' U' M' R' F R F'",
      "R' U2 F R U R' U' F2 U2 F R",
    ],
  },
  {
    name: '20',
    group: 'Punto',
    algs: [
      "r U R' U' M2 U R U' R' U' M'",
      "r' R U R U R' U' M2 U R U' r'",
      "M' U2 M U2 M' U M U2 M' U2 M",
    ],
  },
  {
    name: '21',
    group: 'Cruz (OCLL)',
    algs: [
      "R U2 R' U' R U R' U' R U' R'",
      "y R U R' U R U' R' U R U2 R'",
      "F R U R' U' R U R' U' R U R' U' F'",
    ],
  },
  {
    name: '22',
    group: 'Cruz (OCLL)',
    algs: ["R U2 R2 U' R2 U' R2 U2 R", "f R U R' U' f' F R U R' U' F'", "R' U2 R2 U R2 U R2 U2 R'"],
  },
  {
    name: '23',
    group: 'Cruz (OCLL)',
    algs: ["R2 D' R U2 R' D R U2 R", "R2 D R' U2 R D' R' U2 R'", "y2 R2 D' R U2 R' D R U2 R"],
  },
  {
    name: '24',
    group: 'Cruz (OCLL)',
    algs: ["r U R' U' r' F R F'", "y2 r U R' U' r' F R F'"],
  },
  {
    name: '25',
    group: 'Cruz (OCLL)',
    algs: ["F' r U R' U' r' F R", "R' F R B' R' F' R B", "F R' F' r U R U' r'"],
  },
  {
    name: '26',
    group: 'Cruz (OCLL)',
    algs: [
      "R U2 R' U' R U' R'",
      "L' U' L U' L' U2 L",
      "y' R' U' R U' R' U2 R",
      "R' U' R U' R' U2 R",
    ],
  },
  {
    name: '27',
    group: 'Cruz (OCLL)',
    algs: ["R U R' U R U2 R'", "L' U2 L U L' U L", "y' R' U2 R U R' U R", "y2 L' U2 L U L' U L"],
  },
  {
    name: '28',
    group: 'Esquinas orientadas',
    algs: ["r U R' U' r' R U R U' R'", "M' U M U2 M' U M", "r U R' U' M U R U' R'"],
  },
  {
    name: '29',
    group: 'Awkward',
    algs: [
      "R U R' U' R U' R' F' U' F R U R'",
      "r2 D' r U r' D r2 U' r' U' r",
      "M U R U R' U' R' F R F' M'",
    ],
  },
  {
    name: '30',
    group: 'Awkward',
    algs: [
      "F R' F R2 U' R' U' R U R' F2",
      "r' D' r U' r' D r2 U' r' U r U r'",
      "M U' L' U' L U L F' L' F M'",
    ],
  },
  {
    name: '31',
    group: 'P',
    algs: ["R' U' F U R U' R' F' R", "S' L' U' L U L F' L' f"],
  },
  {
    name: '32',
    group: 'P',
    algs: [
      "R U B' U' R' U R B R'",
      "y2 S R U R' U' R' F R f'",
      "S R U R' U' R' F R f'",
      "L U F' U' L' U L F L'",
    ],
  },
  {
    name: '33',
    group: 'T',
    algs: ["R U R' U' R' F R F'", "F R U' R' U R U R' F'", "y2 L' U' L U L F' L' F"],
  },
  {
    name: '34',
    group: 'C',
    algs: ["R U R2 U' R' F R U R U' F'", "R U R' U' B' R' F R F' B"],
  },
  {
    name: '35',
    group: 'Pez',
    algs: ["R U2 R2 F R F' R U2 R'"],
  },
  {
    name: '36',
    group: 'W',
    algs: ["L' U' L U' L' U L U L F' L' F", "y2 L' U' L U' L' U L U L F' L' F"],
  },
  {
    name: '37',
    group: 'Pez',
    algs: ["F R' F' R U R U' R'", "F R U' R' U' R U R' F'"],
  },
  {
    name: '38',
    group: 'W',
    algs: ["R U R' U R U' R' U' R' F R F'"],
  },
  {
    name: '39',
    group: 'Rayo',
    algs: ["L F' L' U' L U F U' L'", "y L F' L' U' L U F U' L'", "R B' R' U' R U B U' R'"],
  },
  {
    name: '40',
    group: 'Rayo',
    algs: ["R' F R U R' U' F' U R", "y R' F R U R' U' F' U R", "L' B L U L' U' B' U L"],
  },
  {
    name: '41',
    group: 'Awkward',
    algs: ["R U R' U R U2 R' F R U R' U' F'"],
  },
  {
    name: '42',
    group: 'Awkward',
    algs: [
      "R' U' R U' R' U2 R F R U R' U' F'",
      "L' U' L U' L' U2 L F' L' U' L U F",
      "y R' U' R U' R' U2 R F R U R' U' F'",
    ],
  },
  {
    name: '43',
    group: 'P',
    algs: ["R' U' F' U F R", "f' L' U' L U f"],
  },
  {
    name: '44',
    group: 'P',
    algs: ["F U R U' R' F'", "f R U R' U' f'"],
  },
  {
    name: '45',
    group: 'T',
    algs: ["F R U R' U' F'", "y2 F R U R' U' F'"],
  },
  {
    name: '46',
    group: 'C',
    algs: ["R' U' R' F R F' U R"],
  },
  {
    name: '47',
    group: 'L pequeña',
    algs: [
      "R' U' R' F R F' R' F R F' U R",
      "F' L' U' L U L' U' L U F",
      "y' F R' F' R U2 R U' R' U R U2 R'",
    ],
  },
  {
    name: '48',
    group: 'L pequeña',
    algs: ["F R U R' U' R U R' U' F'"],
  },
  {
    name: '49',
    group: 'L pequeña',
    algs: ["r U' r2 U r2 U r2 U' r", "R B' R2 F R2 B R2 F' R"],
  },
  {
    name: '50',
    group: 'L pequeña',
    algs: ["r' U r2 U' r2 U' r2 U r'", "R' F R2 B' R2 F' R2 B R'"],
  },
  {
    name: '51',
    group: 'Línea',
    algs: ["F U R U' R' U R U' R' F'", "f R U R' U' R U R' U' f'"],
  },
  {
    name: '52',
    group: 'Línea',
    algs: ["R U R' U R U' B U' B' R'", "R' F' U' F U' R U R' U R"],
  },
  {
    name: '53',
    group: 'L pequeña',
    algs: ["r' U' R U' R' U R U' R' U2 r", "l' U' L U' L' U L U' L' U2 l"],
  },
  {
    name: '54',
    group: 'L pequeña',
    algs: ["r U R' U R U' R' U R U2 r'", "l U L' U L U' L' U L U2 l'"],
  },
  {
    name: '55',
    group: 'Línea',
    algs: ["R U2 R2 U' R U' R' U2 F R F'", "R' F R U R U' R2 F' R2 U' R' U R U R'"],
  },
  {
    name: '56',
    group: 'Línea',
    algs: [
      "r' U' r U' R' U R U' R' U R r' U r",
      "F R U R' U' R F' r U R' U' r'",
      "r U r' U R U' R' U R U' R' r U' r'",
    ],
  },
  {
    name: '57',
    group: 'Esquinas orientadas',
    algs: ["R U R' U' M' U R U' r'", "R U R' U' r R' U R U' r'"],
  },
];

// ---------- PLL ----------

const PLL: RawCase[] = [
  {
    name: 'Aa',
    group: 'Solo esquinas',
    algs: [
      "x R' U R' D2 R U' R' D2 R2 x'",
      "x L2 D2 L' U' L D2 L' U L'",
      "x' R2 D2 R' U' R D2 R' U R' x",
    ],
  },
  {
    name: 'Ab',
    group: 'Solo esquinas',
    algs: ["x R2 D2 R U R' D2 R U' R x'", "R B' R F2 R' B R F2 R2"],
  },
  {
    name: 'E',
    group: 'Solo esquinas',
    algs: [
      "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
      "R2 U R' U' y R U R' U' R U R' U' R U R' y' R U' R2",
      "x' L' U L D' L' U' L D L' U' L D' L' U L D x",
    ],
  },
  {
    name: 'H',
    group: 'Solo aristas',
    algs: ['M2 U M2 U2 M2 U M2', "M2 U' M2 U2 M2 U' M2", 'R2 U2 R U2 R2 U2 R2 U2 R U2 R2'],
  },
  {
    name: 'Ua',
    group: 'Solo aristas',
    algs: ["R U' R U R U R U' R' U' R2", "M2 U M U2 M' U M2", "R2 U' R' U' R U R U R U' R"],
  },
  {
    name: 'Ub',
    group: 'Solo aristas',
    algs: ["R2 U R U R' U' R' U' R' U R'", "M2 U' M U2 M' U' M2", "R' U R' U' R' U' R' U R U R2"],
  },
  {
    name: 'Z',
    group: 'Solo aristas',
    algs: ["M' U' M2 U' M2 U' M' U2 M2 U", "M2 U M2 U M' U2 M2 U2 M'", "M' U M2 U M2 U M' U2 M2"],
  },
  {
    name: 'F',
    group: 'Intercambio adyacente',
    algs: ["R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R", "R' U R U' R2 F' U' F U R F R' F' R2"],
  },
  {
    name: 'Ja',
    group: 'Intercambio adyacente',
    algs: [
      "R' U L' U2 R U' R' U2 R L U'",
      "x R2 F R F' R U2 r' U r U2 x'",
      "L' U' L F L' U' L U L F' L2 U L",
    ],
  },
  {
    name: 'Jb',
    group: 'Intercambio adyacente',
    algs: ["R U R' F' R U R' U' R' F R2 U' R' U'", "R U2 R' U' R U2 L' U R' U' L"],
  },
  {
    name: 'Ra',
    group: 'Intercambio adyacente',
    algs: [
      "R U' R' U' R U R D R' U' R D' R' U2 R' U'",
      "R U R' F' R U2 R' U2 R' F R U R U2 R'",
      "L U2 L' U2 L F' L' U' L U L F L2",
    ],
  },
  {
    name: 'Rb',
    group: 'Intercambio adyacente',
    algs: ["R2 F R U R U' R' F' R U2 R' U2 R U", "R' U2 R U2 R' F R U R' U' R' F' R2"],
  },
  {
    name: 'T',
    group: 'Intercambio adyacente',
    algs: ["R U R' U' R' F R2 U' R' U' R U R' F'", "R2 U R2 U' R2 U' D R2 U' R2 U R2 D'"],
  },
  {
    name: 'Ga',
    group: 'G',
    algs: ["R2 U R' U R' U' R U' R2 U' D R' U R D'", "R2 u R' U R' U' R u' R2 F' U F"],
  },
  {
    name: 'Gb',
    group: 'G',
    algs: [
      "R' U' R U D' R2 U R' U R U' R U' R2 D",
      "R' U' R y R2 u R' U R U' R u' R2",
      "R' U' R U D' R2 U R' U R U' R U' R2 D U",
    ],
  },
  {
    name: 'Gc',
    group: 'G',
    algs: ["R2 U' R U' R U R' U R2 U D' R U' R' D", "R2 u' R U' R U R' u R2 f R' f'"],
  },
  {
    name: 'Gd',
    group: 'G',
    algs: ["R U R' U' D R2 U' R U' R' U R' U R2 D'", "R U R' y' R2 u' R U' R' U R' u R2"],
  },
  {
    name: 'Na',
    group: 'Intercambio diagonal',
    algs: [
      "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
      "L U' R U2 L' U R' L U' R U2 L' U R'",
      "F' R U R' U' R' F R2 F U' R' U' R U F' R'",
    ],
  },
  {
    name: 'Nb',
    group: 'Intercambio diagonal',
    algs: [
      "R' U R U' R' F' U' F R U R' F R' F' R U' R",
      "R' U L' U2 R U' L R' U L' U2 R U' L",
      "r' D' F r U' r' F' D r2 U r' U' r' F r F'",
    ],
  },
  {
    name: 'V',
    group: 'Intercambio diagonal',
    algs: [
      "R U' R U R' D R D' R U' D R2 U R2 D' R2",
      "R' U R' U' y R' F' R2 U' R' U R' F R F",
      "R' U R U' R' f' U' R U2 R' U' R U' R' f R",
    ],
  },
  {
    name: 'Y',
    group: 'Intercambio diagonal',
    algs: [
      "F R U' R' U' R U R' F' R U R' U' R' F R F'",
      "F R' F R2 U' R' U' R U R' F' R U R' U' F'",
    ],
  },
];

// ---------- F2L ----------

const F2L: RawCase[] = [
  {
    name: '1',
    group: 'Esquina y arista arriba',
    algs: ["U R U' R'", "F' U F U2 R U' R'"],
  },
  {
    name: '2',
    group: 'Esquina y arista arriba',
    algs: ["U' F' U F", "d R' U R"],
  },
  {
    name: '3',
    group: 'Esquina y arista arriba',
    algs: ["F' U' F", "y U L' U' L"],
  },
  {
    name: '4',
    group: 'Esquina y arista arriba',
    algs: ["R U R'"],
  },
  {
    name: '5',
    group: 'Esquina y arista arriba',
    algs: ["U' R U R' U2 R U' R'"],
  },
  {
    name: '6',
    group: 'Esquina y arista arriba',
    algs: ["U F' U' F U2 F' U F"],
  },
  {
    name: '7',
    group: 'Esquina y arista arriba',
    algs: ["U' R U2 R' U2 R U' R'"],
  },
  {
    name: '8',
    group: 'Esquina y arista arriba',
    algs: ["U F' U2 F U2 F' U F"],
  },
  {
    name: '9',
    group: 'Esquina y arista arriba',
    algs: ["U' R U' R' U F' U' F", "d R' U' R U' R' U' R", "U' R U R' U2 F' U' F"],
  },
  {
    name: '10',
    group: 'Esquina y arista arriba',
    algs: ["U' R U R' U R U R'"],
  },
  {
    name: '11',
    group: 'Esquina y arista arriba',
    algs: ["U' R U2 R' U F' U' F", "y' R' U R U' R' U R U2 R' U R"],
  },
  {
    name: '12',
    group: 'Esquina y arista arriba',
    algs: ["R U' R' U R U' R' U2 R U' R'", "R' U2 R2 U R2 U R", "U F' U2 F U' R U R'"],
  },
  {
    name: '13',
    group: 'Esquina y arista arriba',
    algs: ["U F' U F U' F' U' F"],
  },
  {
    name: '14',
    group: 'Esquina y arista arriba',
    algs: ["U' R U' R' U R U R'"],
  },
  {
    name: '15',
    group: 'Esquina y arista arriba',
    algs: ["F' U F U2 R U R'"],
  },
  {
    name: '16',
    group: 'Esquina y arista arriba',
    algs: ["R U' R' U2 F' U' F", "U' R U' R' U d R' U' R"],
  },
  {
    name: '17',
    group: 'Esquina y arista arriba',
    algs: ["R U2 R' U' R U R'"],
  },
  {
    name: '18',
    group: 'Esquina y arista arriba',
    algs: ["F' U2 F U F' U' F"],
  },
  {
    name: '19',
    group: 'Esquina y arista arriba',
    algs: ["U R U2 R' U R U' R'"],
  },
  {
    name: '20',
    group: 'Esquina y arista arriba',
    algs: ["U' F' U2 F U' F' U F"],
  },
  {
    name: '21',
    group: 'Esquina y arista arriba',
    algs: ["U2 R U R' U R U' R'", "R U R' U2 R U2 R' U R U' R'"],
  },
  {
    name: '22',
    group: 'Esquina y arista arriba',
    algs: ["U2 F' U' F U' F' U F"],
  },
  {
    name: '23',
    group: 'Esquina y arista arriba',
    algs: [
      "U R U' R' U' R U' R' U R U' R'",
      "U2 R2 U2 R' U' R U' R2",
      "R U R' U2 R U R' U' R U R'",
    ],
  },
  {
    name: '24',
    group: 'Esquina y arista arriba',
    algs: ["F U R U' R' F' R U' R'", "y U' L' U L U L' U L U' L' U L", "y U2 L2 U2 L U L' U L2"],
  },
  {
    name: '25',
    group: 'Esquina en la ranura',
    algs: ["U' R' F R F' R U R'", "R' F' R U R U' R' F"],
  },
  {
    name: '26',
    group: 'Esquina en la ranura',
    algs: ["U R U' R' U' F' U F"],
  },
  {
    name: '27',
    group: 'Esquina en la ranura',
    algs: ["R U' R' U R U' R'"],
  },
  {
    name: '28',
    group: 'Esquina en la ranura',
    algs: ["F' U F U' F' U F"],
  },
  {
    name: '29',
    group: 'Esquina en la ranura',
    algs: ["R' F R F' U R U' R'", "y L' U' L U L' U' L"],
  },
  {
    name: '30',
    group: 'Esquina en la ranura',
    algs: ["R U R' U' R U R'"],
  },
  {
    name: '31',
    group: 'Arista en la ranura',
    algs: ["U' R' F R F' R U' R'", "U R U' R' U F' U F", "R U' R' U y L' U L"],
  },
  {
    name: '32',
    group: 'Arista en la ranura',
    algs: ["R U R' U' R U R' U' R U R'", "y L' U' L U L' U' L U L' U' L"],
  },
  {
    name: '33',
    group: 'Arista en la ranura',
    algs: ["U' R U' R' U2 R U' R'"],
  },
  {
    name: '34',
    group: 'Arista en la ranura',
    algs: ["U R U R' U2 R U R'"],
  },
  {
    name: '35',
    group: 'Arista en la ranura',
    algs: ["U' R U R' U F' U' F", "U2 R U R' U F' U' F"],
  },
  {
    name: '36',
    group: 'Arista en la ranura',
    algs: ["U F' U' F U' R U R'"],
  },
  {
    name: '37',
    group: 'Par en la ranura',
    algs: [
      "R2 U2 F R2 F' U2 R' U R'",
      "R U' R' d R' U2 R U2 R' U R",
      "R U2 R' U R U2 R' U F' U' F",
    ],
  },
  {
    name: '38',
    group: 'Par en la ranura',
    algs: ["R U' R' U' R U R' U2 R U' R'"],
  },
  {
    name: '39',
    group: 'Par en la ranura',
    algs: ["R U' R' U R U2 R' U R U' R'", "R U R' U2 R U' R' U R U R'", "R U2 R U R' U R U2 R2"],
  },
  {
    name: '40',
    group: 'Par en la ranura',
    algs: ["R U R' U' R U' R' U2 F' U' F"],
  },
  {
    name: '41',
    group: 'Par en la ranura',
    algs: ["R U' R' U' R U' R' U F' U' F", "R F U R U' R' F' U' R'"],
  },
];

function build(set: AlgSet, raw: RawCase[]): AlgCase[] {
  return raw.map((c) => ({ id: `${set}-${c.name}`, set, ...c }));
}

export const ALG_CASES: Record<AlgSet, readonly AlgCase[]> = {
  f2l: build('f2l', F2L),
  oll: build('oll', OLL),
  pll: build('pll', PLL),
};
