// src/data/metricGlossary.ts
// Glosario alineado con meta.metric_glossary de
// src/data/scouting_graph_data.json (mismas claves y textos).
export interface MetricDefinition {
  key: string;
  label: string;
  unit: string;
  definition: string;
  tacticalContext: string;
}

export const METRIC_GLOSSARY: Record<string, MetricDefinition> = {
  pass_acc: {
    key: "pass_acc",
    label: "Precisión de pase",
    unit: "%",
    definition:
      "Porcentaje de pases completados respecto al total de pases intentados.",
    tacticalContext:
      "Mide fiabilidad en la circulación y seguridad bajo presión.",
  },
  passes_p90: {
    key: "passes_p90",
    label: "Pases por 90'",
    unit: "pases/90'",
    definition: "Número de pases intentados por cada 90 minutos jugados.",
    tacticalContext:
      "Volumen de participación en la construcción y consolidación de la posesión.",
  },
  prog_passes_p90: {
    key: "prog_passes_p90",
    label: "Pases progresivos por 90'",
    unit: "pases/90'",
    definition:
      "Pase completado que avanza al menos 15 m hacia la portería rival (≈25% de la distancia restante en el marco StatsBomb), por 90'.",
    tacticalContext:
      "Mide la capacidad real de romper líneas de presión y avanzar el bloque.",
  },
  crosses_p90: {
    key: "crosses_p90",
    label: "Centros por 90'",
    unit: "centros/90'",
    definition:
      "Pases completados con el cualificador de centro al área rival, por 90'.",
    tacticalContext:
      "Diferencia laterales y extremos de amplitud pura frente a perfiles interiores; genera situaciones de remate desde la banda.",
  },
  key_passes_p90: {
    key: "key_passes_p90",
    label: "Pases clave por 90'",
    unit: "pases/90'",
    definition:
      "Último pase completado que habilita directamente un remate de un compañero, independientemente de si termina en gol, por 90'.",
    tacticalContext:
      "Evalúa la generación directa de ocasiones de tiro en el último tercio.",
  },
  carries_p90: {
    key: "carries_p90",
    label: "Conducciones por 90'",
    unit: "conducciones/90'",
    definition:
      "Conducciones de balón por 90'; las progresivas avanzan al menos 5 m hacia la portería rival (excluyendo el 40% más cercano a la propia).",
    tacticalContext:
      "Identifica jugadores que superan rivales mediante transporte de balón y fijación.",
  },
  def_actions_p90: {
    key: "def_actions_p90",
    label: "Acciones defensivas por 90'",
    unit: "acciones/90'",
    definition:
      "Duelos, intercepciones, recuperaciones y presiones defensivas, por 90'.",
    tacticalContext:
      "Eficacia en el duelo 1v1, lectura de líneas de pase e intensidad tras pérdida.",
  },
  shots_p90: {
    key: "shots_p90",
    label: "Remates por 90'",
    unit: "remates/90'",
    definition: "Remates intentados por cada 90 minutos jugados.",
    tacticalContext:
      "Refleja el volumen de finalización; la calidad de esas situaciones se evalúa con xG (ángulo, distancia y tipo de asistencia).",
  },
  clearances_p90: {
    key: "clearances_p90",
    label: "Despejes por 90'",
    unit: "despejes/90'",
    definition:
      "Acciones de despeje del balón en zonas propias, por 90'.",
    tacticalContext:
      "Capacidad de despejar el área y neutralizar centros laterales y juego aéreo rival.",
  },
  interceptions_p90: {
    key: "interceptions_p90",
    label: "Intercepciones por 90'",
    unit: "intercepciones/90'",
    definition:
      "Cortes de trayectoria de pase rival mediante lectura táctica y anticipación sin necesidad de entrar en disputa física, por 90'.",
    tacticalContext:
      "Refleja posicionamiento preventivo y lectura de líneas de pase.",
  },

  // Claves reales del dataset 2025/26. Mismo texto que METRIC_DEFINITIONS (src/lib/data.ts).
  passes_completed: {
    key: "passes_completed",
    label: "Pases/90",
    unit: "/90",
    definition: "Número de pases completados por cada 90 minutos jugados.",
    tacticalContext:
      "Volumen y fiabilidad de la participación del jugador en la circulación del balón y la construcción de la posesión.",
  },
  progressive_passes: {
    key: "progressive_passes",
    label: "Pases prog.",
    unit: "/90",
    definition:
      "Pases completados que avanzan al menos 15 metros hacia la portería rival o un 25 % de la distancia restante al marco (criterio StatsBomb), por cada 90 minutos jugados.",
    tacticalContext:
      "Capacidad de romper líneas de presión y progresar el bloque hacia campo rival.",
  },
  dribbles_completed: {
    key: "dribbles_completed",
    label: "Regates",
    unit: "/90",
    definition:
      "Regates completados por cada 90 minutos jugados; se contabiliza cada conducción en la que el jugador supera a un rival manteniendo el control del balón.",
    tacticalContext:
      "Capacidad de superar rivales en 1v1 y generar ventaja en zonas de creación.",
  },
  key_passes: {
    key: "key_passes",
    label: "Pases clave",
    unit: "/90",
    definition:
      "Último pase completado que habilita directamente un remate de un compañero, por cada 90 minutos jugados.",
    tacticalContext:
      "Generación directa de ocasiones de gol en el último tercio del campo.",
  },
  xa: {
    key: "xa",
    label: "xA",
    unit: "",
    definition:
      "Expected assists: probabilidad esperada de que el pase previo a un remate se convierta en gol, según ángulo, distancia y tipo de pase.",
    tacticalContext:
      "Calidad de las ocasiones creadas para los compañeros, más allá del recuento de pases clave.",
  },
  np_xg: {
    key: "np_xg",
    label: "npxG",
    unit: "",
    definition:
      "Expected goals sin penaltis: probabilidad esperada de gol acumulada por los remates del jugador, excluyendo los lanzamientos de penalti.",
    tacticalContext:
      "Calidad de las ocasiones de finalización generadas por el propio jugador en juego abierto.",
  },
  shots_on_target: {
    key: "shots_on_target",
    label: "Remates a puerta",
    unit: "/90",
    definition: "Remates dirigidos a puerta por cada 90 minutos jugados.",
    tacticalContext:
      "Volumen de finalización con precisión; obliga al portero y mide la capacidad de convertir ocasiones en tiros útiles.",
  },
  tackles_won: {
    key: "tackles_won",
    label: "Entradas ganadas",
    unit: "/90",
    definition:
      "Entradas defensivas ganadas por cada 90 minutos jugados; duelos en los que el jugador roba el balón al rival.",
    tacticalContext:
      "Eficacia en el duelo 1v1 y agresividad en la recuperación del balón.",
  },
  interceptions: {
    key: "interceptions",
    label: "Intercepciones",
    unit: "/90",
    definition:
      "Cortes de trayectoria de pases rivales por lectura y anticipación, sin entrar en disputa física, por cada 90 minutos jugados.",
    tacticalContext:
      "Posicionamiento preventivo y lectura de las líneas de pase del rival.",
  },
  clearances: {
    key: "clearances",
    label: "Despejes",
    unit: "/90",
    definition:
      "Acciones en las que el jugador aleja el balón de su propia área por cada 90 minutos jugados.",
    tacticalContext:
      "Capacidad de despejar el área y neutralizar centros laterales y juego aéreo rival.",
  },
};
