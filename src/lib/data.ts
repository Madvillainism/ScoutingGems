import type {
  Bounds,
  GraphLink,
  MetricDefinition,
  MetricKey,
  ModelData,
  ModelKey,
  PlayerNode,
  ScoutingData,
} from "../types/scouting";

const CACHE_KEY = "__scoutingData";

/** Las 10 claves reales presentes en cada nodo del JSON 2025/26. */
export const METRIC_KEYS: MetricKey[] = [
  "passes_completed",
  "progressive_passes",
  "dribbles_completed",
  "key_passes",
  "xa",
  "np_xg",
  "shots_on_target",
  "tackles_won",
  "interceptions",
  "clearances",
];

/** Etiquetas cortas para ejes de radar, leyenda y cabeceras de tabla. */
export const METRIC_LABELS: Record<string, string> = {
  passes_completed: "Pases/90",
  progressive_passes: "Pases prog.",
  dribbles_completed: "Regates",
  key_passes: "Pases clave",
  xa: "xA",
  np_xg: "npxG",
  shots_on_target: "Remates a puerta",
  tackles_won: "Entradas ganadas",
  interceptions: "Intercepciones",
  clearances: "Despejes",
};

/** Definiciones tácticas objetivas; mismo texto que en el glosario local. */
export const METRIC_DEFINITIONS: Record<string, MetricDefinition> = {
  passes_completed: {
    label: "Pases/90",
    unit: "/90",
    definition: "Número de pases completados por cada 90 minutos jugados.",
    tactical_context:
      "Volumen y fiabilidad de la participación del jugador en la circulación del balón y la construcción de la posesión.",
  },
  progressive_passes: {
    label: "Pases prog.",
    unit: "/90",
    definition:
      "Pases completados que avanzan al menos 15 metros hacia la portería rival o un 25 % de la distancia restante al marco (criterio StatsBomb), por cada 90 minutos jugados.",
    tactical_context:
      "Capacidad de romper líneas de presión y progresar el bloque hacia campo rival.",
  },
  dribbles_completed: {
    label: "Regates",
    unit: "/90",
    definition:
      "Regates completados por cada 90 minutos jugados; se contabiliza cada conducción en la que el jugador supera a un rival manteniendo el control del balón.",
    tactical_context:
      "Capacidad de superar rivales en 1v1 y generar ventaja en zonas de creación.",
  },
  key_passes: {
    label: "Pases clave",
    unit: "/90",
    definition:
      "Último pase completado que habilita directamente un remate de un compañero, por cada 90 minutos jugados.",
    tactical_context:
      "Generación directa de ocasiones de gol en el último tercio del campo.",
  },
  xa: {
    label: "xA",
    unit: "",
    definition:
      "Expected assists: probabilidad esperada de que el pase previo a un remate se convierta en gol, según ángulo, distancia y tipo de pase.",
    tactical_context:
      "Calidad de las ocasiones creadas para los compañeros, más allá del recuento de pases clave.",
  },
  np_xg: {
    label: "npxG",
    unit: "",
    definition:
      "Expected goals sin penaltis: probabilidad esperada de gol acumulada por los remates del jugador, excluyendo los lanzamientos de penalti.",
    tactical_context:
      "Calidad de las ocasiones de finalización generadas por el propio jugador en juego abierto.",
  },
  shots_on_target: {
    label: "Remates a puerta",
    unit: "/90",
    definition: "Remates dirigidos a puerta por cada 90 minutos jugados.",
    tactical_context:
      "Volumen de finalización con precisión; obliga al portero y mide la capacidad de convertir ocasiones en tiros útiles.",
  },
  tackles_won: {
    label: "Entradas ganadas",
    unit: "/90",
    definition:
      "Entradas defensivas ganadas por cada 90 minutos jugados; duelos en los que el jugador roba el balón al rival.",
    tactical_context:
      "Eficacia en el duelo 1v1 y agresividad en la recuperación del balón.",
  },
  interceptions: {
    label: "Intercepciones",
    unit: "/90",
    definition:
      "Cortes de trayectoria de pases rivales por lectura y anticipación, sin entrar en disputa física, por cada 90 minutos jugados.",
    tactical_context:
      "Posicionamiento preventivo y lectura de las líneas de pase del rival.",
  },
  clearances: {
    label: "Despejes",
    unit: "/90",
    definition:
      "Acciones en las que el jugador aleja el balón de su propia área por cada 90 minutos jugados.",
    tactical_context:
      "Capacidad de despejar el área y neutralizar centros laterales y juego aéreo rival.",
  },
};

/** Ejes de radar por macro-rol usando las claves reales del dataset. */
export const ROLE_AXES_LIVE: Record<string, string[]> = {
  "Center Back": [
    "clearances",
    "interceptions",
    "tackles_won",
    "progressive_passes",
    "passes_completed",
    "xa",
  ],
  "Full Back": [
    "passes_completed",
    "progressive_passes",
    "dribbles_completed",
    "tackles_won",
    "interceptions",
    "xa",
  ],
  "Defensive/Central Midfielder": [
    "tackles_won",
    "interceptions",
    "progressive_passes",
    "passes_completed",
    "xa",
    "key_passes",
  ],
  "Attacking Midfielder / Winger": [
    "passes_completed",
    "progressive_passes",
    "dribbles_completed",
    "key_passes",
    "xa",
    "np_xg",
  ],
  Forward: [
    "shots_on_target",
    "np_xg",
    "key_passes",
    "dribbles_completed",
    "progressive_passes",
    "xa",
  ],
};

/** Ejes del radar para un rol; "ALL", ausente o desconocido => las 10 métricas. */
export function axesForLiveRole(role?: string): { key: string; label: string }[] {
  const configured = role && role !== "ALL" ? ROLE_AXES_LIVE[role] : undefined;
  const keys = configured?.length ? configured : METRIC_KEYS;
  return keys.map((key) => ({ key, label: METRIC_LABELS[key] ?? key }));
}

/** Alias de compatibilidad con la firma anterior de `axesForRole`. */
export function axesForRole(role?: string): { key: string; label: string }[] {
  return axesForLiveRole(role);
}

type LooseNode = Record<string, unknown>;

function numericValue(node: LooseNode, key: string): number {
  const raw = node[key];
  const value = typeof raw === "number" ? raw : Number(raw ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function usableBounds(bounds: Bounds | undefined | null): bounds is Bounds {
  if (!bounds) return false;
  const { min, max } = bounds;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return false;
  if (max <= min) return false;
  // Los bounds heredados del JSON antiguo son 0..1 y no informativos.
  if (min === 0 && max === 1) return false;
  return true;
}

/**
 * Rangos reales de una métrica para un rol, calculados sobre `data.nodes`.
 * Descarta los bounds del JSON cuando son 0..1 o degenerados y cae a 0..1
 * si no hay valores finitos para ese rol/clave.
 */
export function liveBounds(
  data: ScoutingData,
  role: string,
  key: string,
): { min: number; max: number } {
  const jsonBounds = data.bounds?.by_role?.[role]?.[key];
  if (usableBounds(jsonBounds)) return { min: jsonBounds.min, max: jsonBounds.max };

  const values = data.nodes
    .filter((node) => node.role === role)
    .map((node) => numericValue(node as unknown as LooseNode, key));

  if (!values.length) return { min: 0, max: 1 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return { min: 0, max: 1 };
  }
  return { min, max };
}

/** Normalización 0..1 con bounds vivos y ajuste opcional por contexto de equipo. */
export function normalizeLiveMetric(
  data: ScoutingData,
  player: PlayerNode,
  key: string,
  mode: "raw" | "team_adjusted" = "raw",
): number {
  const { min, max } = liveBounds(data, player.role, key);
  const span = max - min;
  const value = numericValue(player as unknown as LooseNode, key);
  const normalized =
    span > 0 && Number.isFinite(value)
      ? Math.max(0, Math.min(1, (value - min) / span))
      : 0.5;
  if (mode === "raw") return normalized;
  return Math.max(0, Math.min(1, normalized * contextMultiplier(data, player)));
}

/** El JSON se incrusta una sola vez en la pagina y se parsea aqui. */
export function loadData(): ScoutingData {
  const cached = (window as unknown as Record<string, ScoutingData | undefined>)[CACHE_KEY];
  if (cached) return cached;
  const element = document.getElementById("scouting-data");
  if (!element?.textContent) throw new Error("Falta el bloque #scouting-data");
  const data = JSON.parse(element.textContent) as ScoutingData;
  (window as unknown as Record<string, ScoutingData>)[CACHE_KEY] = data;
  return data;
}

export function getPlayer(data: ScoutingData, id: number | null): PlayerNode | undefined {
  return id == null ? undefined : data.nodes.find((n) => n.id === id);
}

export function getModel(data: ScoutingData, key: ModelKey): ModelData {
  return data.models[key];
}

export interface NeighborLink extends GraphLink {
  other: number;
}

/** Los enlaces re-entrenados pueden repetir un par; se conserva el mayor peso. */
export function neighborsOf(data: ScoutingData, model: ModelKey, id: number): NeighborLink[] {
  const best = new Map<number, NeighborLink>();
  for (const link of getModel(data, model).links) {
    if (link.source !== id && link.target !== id) continue;
    const other = link.source === id ? link.target : link.source;
    const previous = best.get(other);
    if (!previous || link.weight > previous.weight) {
      best.set(other, {
        source: link.source,
        target: link.target,
        weight: link.weight,
        other,
      });
    }
  }
  return [...best.values()].sort((a, b) => b.weight - a.weight);
}

export function hybridIds(data: ScoutingData, model: ModelKey): Set<number> {
  const roles = new Map(data.nodes.map((n) => [n.id, n.role]));
  const ids = new Set<number>();
  for (const link of getModel(data, model).links) {
    if (roles.get(link.source) !== roles.get(link.target)) {
      ids.add(link.source);
      ids.add(link.target);
    }
  }
  return ids;
}

export function normalizeMetric(player: PlayerNode, key: MetricKey, data: ScoutingData): number {
  return normalizeLiveMetric(data, player, key, "raw");
}

/** Multiplicador de dificultad: mas merito en equipos debiles (TSI bajo). */
export function contextMultiplier(data: ScoutingData, player: PlayerNode): number {
  const league = data.meta.leagues[player.league_id];
  const elo = league?.elo_weight ?? 1;
  const tsi = player.team_strength_index ?? data.meta.team_context[player.team]?.team_strength_index ?? 0.5;
  return 1 + (0.5 - tsi) * 0.25 * elo;
}

export function metricValue(
  data: ScoutingData,
  player: PlayerNode,
  key: MetricKey,
  mode: "raw" | "team_adjusted",
): number {
  return normalizeLiveMetric(data, player, key, mode);
}

export function leagueName(data: ScoutingData, player: PlayerNode): string {
  return data.meta.leagues[player.league_id]?.name ?? player.league_id;
}

export function isCrossLeague(a: PlayerNode, b: PlayerNode): boolean {
  return a.league_id !== b.league_id;
}

export function isCategoryJump(data: ScoutingData, a: PlayerNode, b: PlayerNode): boolean {
  if (isCrossLeague(a, b)) return true;
  const tierA = data.meta.team_context[a.team]?.tier ?? data.meta.leagues[a.league_id]?.tier;
  const tierB = data.meta.team_context[b.team]?.tier ?? data.meta.leagues[b.league_id]?.tier;
  return tierA !== tierB;
}

export function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}
