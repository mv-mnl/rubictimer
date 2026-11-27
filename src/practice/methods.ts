/** Un método de resolución dividido en fases, para la práctica por fases. */
export interface PracticeMethod {
  id: string;
  name: string;
  phases: readonly string[];
  /**
   * Proporción aproximada del tiempo total que suele ocupar cada fase (suma 1).
   * Son valores orientativos para detectar desequilibrios, no una regla exacta.
   */
  reference: readonly number[];
  /** Consejo de práctica para cada fase. */
  tips: readonly string[];
}

export const METHODS: readonly PracticeMethod[] = [
  {
    id: 'cfop',
    name: 'CFOP',
    phases: ['Cruz', 'F2L', 'OLL', 'PLL'],
    reference: [0.12, 0.48, 0.18, 0.22],
    tips: [
      'Planea la cruz completa durante la inspección y resuélvela en ≤ 8 movimientos. Practica hacerla en la cara de abajo sin mirarla.',
      'Es donde más tiempo se gana. Resuelve lento sin pausas (lookahead): mientras insertas un par, busca el siguiente. Aprende los casos de F2L intuitivo y evita rotaciones de cubo.',
      'Si usas OLL en 2 pasos, aprende el OLL completo poco a poco empezando por los casos más frecuentes. Repite cada algoritmo hasta hacerlo sin pensar.',
      'Aprende los 21 PLL y practica el reconocimiento desde dos caras. Ejecuta cada algoritmo varias veces seguidas para ganar velocidad de dedos.',
    ],
  },
  {
    id: 'roux',
    name: 'Roux',
    phases: ['1er bloque', '2º bloque', 'CMLL', 'LSE'],
    reference: [0.18, 0.32, 0.2, 0.3],
    tips: [
      'Planea el primer bloque completo en la inspección. Practícalo con límite de movimientos (≤ 8).',
      'Trabaja la eficiencia: usa movimientos r y M en lugar de rotaciones, y busca el siguiente par mientras insertas.',
      'Aprende los 42 CMLL por grupos y mejora el reconocimiento.',
      'Practica EO + UL/UR con patrones fijos; el LSE rápido se basa en M-slices fluidos.',
    ],
  },
  {
    id: 'lbl',
    name: 'Principiante (capas)',
    phases: ['Cruz', '1ª capa', '2ª capa', 'Última capa'],
    reference: [0.12, 0.25, 0.28, 0.35],
    tips: [
      'Intenta hacer la cruz directamente en la cara de abajo, sin pasar por la "margarita".',
      'Mira dónde está la siguiente esquina antes de terminar la actual para no quedarte buscando.',
      'Aprende a insertar aristas sin sacarlas primero y elige el algoritmo según el lado.',
      'Cuando la última capa sea consistente, es buen momento para pasar a CFOP (F2L + OLL/PLL).',
    ],
  },
];

export function getMethod(id: string | undefined): PracticeMethod | undefined {
  return id === undefined ? undefined : METHODS.find((m) => m.id === id);
}
