// src/data/metricGlossary.ts
export interface MetricDefinition {
  key: string;
  label: string;
  unit: string;
  definition: string;
  tacticalContext: string;
}

export const METRIC_GLOSSARY: Record<string, MetricDefinition> = {
  prog_passes: {
    key: "prog_passes",
    label: "Pases Progresivos",
    unit: "por 90 min",
    definition:
      "Pase completado que acerca el balón hacia la portería rival al menos un 25% de la distancia restante (mínimo 10 metros en campo propio o 3 metros en campo rival) o cualquier pase completado dentro del área.",
    tacticalContext:
      "Mide la capacidad real de romper líneas de presión y avanzar el bloque.",
  },
  prog_carries: {
    key: "prog_carries",
    label: "Conducciones Progresivas",
    unit: "por 90 min",
    definition:
      "Conducción en la que el jugador avanza el balón al menos 5 metros hacia la portería rival (excluyendo el 40% más cercano a su propia portería).",
    tacticalContext:
      "Identifica jugadores que superan rivales mediante transporte de balón y fijación.",
  },
  key_passes: {
    key: "key_passes",
    label: "Pases Clave",
    unit: "por 90 min",
    definition:
      "Último pase completado que habilita directamente un remate de un compañero, independientemente de si termina en gol.",
    tacticalContext:
      "Evalúa la generación directa de ocasiones de tiro en el último tercio.",
  },
  np_xg: {
    key: "np_xg",
    label: "xG sin Penaltis (npxG)",
    unit: "por 90 min",
    definition:
      "Suma de las probabilidades de gol de cada remate realizado excluyendo lanzamientos desde el punto de penalti, calculada según ángulo, distancia y tipo de asistencia.",
    tacticalContext:
      "Refleja la calidad real de las situaciones de remate que genera o encuentra el delantero.",
  },
  touches_box: {
    key: "touches_box",
    label: "Toques en Área Rival",
    unit: "por 90 min",
    definition:
      "Total de intervenciones con el balón registradas dentro del área penal contraria.",
    tacticalContext:
      "Indica presencia ofensiva y agresividad para atacar zonas de finalización.",
  },
  passes_final_third: {
    key: "passes_final_third",
    label: "Pases al Último Tercio",
    unit: "por 90 min",
    definition:
      "Pases completados cuyo origen está en los dos primeros tercios del campo y cuyo destino entra en el tercio ofensivo.",
    tacticalContext:
      "Mide la capacidad de consolidar posesión en campo contrario.",
  },
  tackles_won: {
    key: "tackles_won",
    label: "Entradas Ganadas",
    unit: "por 90 min",
    definition:
      "Disputas defensivas al ras de suelo en las que el defensor recupera la posesión o despeja el balón fuera de control del atacante.",
    tacticalContext: "Evalúa eficacia en el duelo 1v1 defensivo.",
  },
  interceptions: {
    key: "interceptions",
    label: "Intercepciones",
    unit: "por 90 min",
    definition:
      "Cortes de trayectoria de pase rival mediante lectura táctica y anticipación sin necesidad de entrar en disputa física.",
    tacticalContext:
      "Refleja posicionamiento preventivo y lectura de líneas de pase.",
  },
  ball_recoveries: {
    key: "ball_recoveries",
    label: "Recuperaciones",
    unit: "por 90 min",
    definition:
      "Acciones en las que un jugador se hace con un balón dividido o suelto sin posesión previa clara de ningún equipo.",
    tacticalContext:
      "Clave para medir intensidad tras pérdida y dominio de segundas jugadas.",
  },
  aerial_duels_won: {
    key: "aerial_duels_won",
    label: "Duelos Aéreos Ganados",
    unit: "por 90 min",
    definition:
      "Disputas por balones elevados en las que el jugador logra contactar primero y dirigir el balón.",
    tacticalContext:
      "Determinante en juego directo, balón parado y defensa de centros laterales.",
  },
  dribbles_completed: {
    key: "dribbles_completed",
    label: "Regates Completados",
    unit: "por 90 min",
    definition:
      "Intentos de desborde 1v1 en los que el atacante supera al defensor manteniendo el control del balón.",
    tacticalContext:
      "Mide desequilibrio individual en espacios reducidos o banda.",
  },
  crosses_completed: {
    key: "crosses_completed",
    label: "Centros Completados",
    unit: "por 90 min",
    definition:
      "Envíos desde zonas laterales hacia el área rival que conectan con un compañero.",
    tacticalContext:
      "Diferencia laterales/extremos de amplitud pura frente a perfiles interiores.",
  },
  pass_accuracy: {
    key: "pass_accuracy",
    label: "Precisión de Pase",
    unit: "%",
    definition:
      "Porcentaje de pases completados respecto al total de pases intentados.",
    tacticalContext:
      "Mide fiabilidad en la circulación y seguridad bajo presión.",
  },
};
