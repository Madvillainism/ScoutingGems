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
};
