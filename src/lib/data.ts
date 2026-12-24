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

/** Vecinos del grafo reprocesado (adjusted_links), con fallback a links base. */
export function reprocessedNeighborsOf(
  data: ScoutingData,
  model: ModelKey,
  id: number,
): NeighborLink[] {
  const modelData = getModel(data, model);
  const links = modelData.adjusted_links?.length ? modelData.adjusted_links : modelData.links;
  const best = new Map<number, NeighborLink>();
  for (const link of links) {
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

function linkPairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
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

// ---------------------------------------------------------------------------
// Edad dinámica a partir de la fecha de nacimiento (AAAA-MM-DD)
// ---------------------------------------------------------------------------

const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Edad cumplida (años) en la fecha indicada; null si la fecha no es válida. */
export function ageFromDob(dob: string | null | undefined, now: Date = new Date()): number | null {
  if (!dob) return null;
  const match = DOB_RE.exec(String(dob).slice(0, 10));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth() + 1;
  const nowDay = now.getUTCDate();
  let age = nowYear - year;
  if (nowMonth < month || (nowMonth === month && nowDay < day)) age -= 1;
  return age >= 0 && age < 120 ? age : null;
}

export function playerAge(player: PlayerNode, now: Date = new Date()): number | null {
  return ageFromDob(player.date_of_birth, now);
}

export function formatAge(player: PlayerNode, now: Date = new Date()): string {
  const age = playerAge(player, now);
  return age == null ? "Edad no disponible" : `${age} años`;
}

export function formatDob(dob: string | null | undefined): string {
  if (!dob) return "";
  const [year, month, day] = String(dob).slice(0, 10).split("-");
  if (!year || !month || !day) return "";
  return `${day}/${month}/${year}`;
}

export const AGE_FILTERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "ALL", label: "Todas las edades" },
  { value: "U21", label: "Sub-21 (≤20)" },
  { value: "21-23", label: "21–23 años" },
  { value: "24-26", label: "24–26 años" },
  { value: "27-29", label: "27–29 años" },
  { value: "30+", label: "30+ años" },
];

export function matchesAgeFilter(dob: string | null | undefined, filter: string, now: Date = new Date()): boolean {
  if (!filter || filter === "ALL") return true;
  const age = ageFromDob(dob, now);
  if (age == null) return false;
  if (filter === "U21") return age <= 20;
  if (filter === "21-23") return age >= 21 && age <= 23;
  if (filter === "24-26") return age >= 24 && age <= 26;
  if (filter === "27-29") return age >= 27 && age <= 29;
  if (filter === "30+") return age >= 30;
  return true;
}

// ---------------------------------------------------------------------------
// Filtros compartidos entre HUD, renderer y tabla
// ---------------------------------------------------------------------------

export interface NodeFilterState {
  leagueFilter: string;
  roleFilter: string;
  ageFilter: string;
  archetypeFilter: string;
  styleFilter: string;
}

/** Un nodo es visible si cumple todos los filtros activos (sin el de búsqueda). */
export function nodeMatchesFilters(
  node: PlayerNode,
  state: NodeFilterState,
  now: Date = new Date(),
): boolean {
  if (state.leagueFilter !== "ALL" && node.league_id !== state.leagueFilter) return false;
  if (state.roleFilter !== "ALL" && node.role !== state.roleFilter) return false;
  if (!matchesAgeFilter(node.date_of_birth, state.ageFilter, now)) return false;
  if (state.archetypeFilter !== "ALL") {
    const id = node.archetype_id != null ? String(node.archetype_id) : "";
    const label = node.archetype_label ?? "";
    if (id !== state.archetypeFilter && label !== state.archetypeFilter) return false;
  }
  if (state.styleFilter !== "ALL") {
    const style = node.team_style_label ?? "No disponible";
    if (style !== state.styleFilter) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Arquetipos, estilos y valores de mercado
// ---------------------------------------------------------------------------

export function archetypeLabelFor(node: PlayerNode): string {
  return node.archetype_label ?? node.archetype_mix?.[0]?.label ?? node.cluster_label ?? "Sin arquetipo";
}

export function archetypeColorFor(data: ScoutingData, node: PlayerNode): string {
  const id = node.archetype_id ?? node.cluster_id;
  const def = data.meta.archetypes?.find((a) => a.id === id);
  if (def?.color) return def.color;
  return data.meta.cluster_colors?.[String(id)] ?? "#64748b";
}

export function styleLabelFor(node: PlayerNode): string {
  return node.team_style_label ?? "No disponible";
}

export function formatMarketValue(valueEur: number): string {
  if (!Number.isFinite(valueEur) || valueEur <= 0) return "—";
  if (valueEur >= 1_000_000) {
    return `${(valueEur / 1_000_000).toFixed(1).replace(".", ",")} M€`;
  }
  if (valueEur >= 1_000) {
    return `${Math.round(valueEur / 1_000).toLocaleString("es-ES")} mil €`;
  }
  return `${Math.round(valueEur).toLocaleString("es-ES")} €`;
}

export function formatDisplayValue(value: number | null | undefined, unit: string): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (unit === "%") return `${value.toFixed(1)}%`;
  if (unit === "partidos" || unit === "goles" || unit === "asistencias") {
    return Math.round(value).toLocaleString("es-ES");
  }
  if (unit === "m/90") return `${Math.round(value).toLocaleString("es-ES")}`;
  return value.toFixed(2);
}

// ---------------------------------------------------------------------------
// Context Adjusted Index, Clutch Factor y Big Stage Index
// ---------------------------------------------------------------------------

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Mismos puntos que el enriquecimiento local para el factor de edad. */
export const AGE_FACTOR_POINTS: ReadonlyArray<{ age: number; factor: number }> = [
  { age: 18, factor: 1.05 },
  { age: 21, factor: 1.05 },
  { age: 24, factor: 1.025 },
  { age: 27, factor: 1 },
  { age: 30, factor: 0.94 },
  { age: 33, factor: 0.88 },
  { age: 36, factor: 0.84 },
  { age: 40, factor: 0.8 },
];

export function contextAgeFactor(age: number | null | undefined): number {
  if (age == null || !Number.isFinite(age)) return 1;
  const pts = AGE_FACTOR_POINTS;
  if (age <= pts[0].age) return pts[0].factor;
  if (age >= pts[pts.length - 1].age) return pts[pts.length - 1].factor;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (age >= a.age && age <= b.age) {
      const t = (age - a.age) / (b.age - a.age || 1);
      return a.factor + (b.factor - a.factor) * t;
    }
  }
  return 1;
}

export function contextMarketValueFactor(valueEur: number | null | undefined): number {
  if (valueEur == null || !Number.isFinite(valueEur) || valueEur <= 0) return 1;
  const z = clamp((Math.log10(Math.max(valueEur, 1)) - 6.7) / 1.0, -1.2, 1.5);
  return 1 + 0.05 * z;
}

export interface ContextFactorBreakdown {
  metricFit: number;
  age: number | null;
  ageFactor: number;
  marketValueAvailable: boolean;
  marketValueFactor: number;
  leagueFactor: number;
  teamFactor: number;
  leagueTier: number;
  leagueEloWeight: number;
  teamStrengthIndex: number;
  contextFactor: number;
  contextIndex: number;
}

export function contextIndexFor(player: PlayerNode): number {
  if (typeof player.context_adjusted_index === "number" && Number.isFinite(player.context_adjusted_index)) {
    return clamp(player.context_adjusted_index, 0, 100);
  }
  if (typeof player.context_adjusted_score === "number" && Number.isFinite(player.context_adjusted_score)) {
    return clamp(player.context_adjusted_score * 100, 0, 100);
  }
  return 50;
}

export function clutchFactorFor(player: PlayerNode): number {
  const value = player.clutch_factor;
  return typeof value === "number" && Number.isFinite(value) ? value : 1;
}

export function bigStageIndexFor(player: PlayerNode, fallback = 50): number {
  const value = player.big_stage_index;
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, 0, 100) : fallback;
}

/** Factores multiplicativos del CAI con fallback neutro si faltan componentes. */
export function contextFactorsFor(player: PlayerNode): ContextFactorBreakdown {
  const c = player.context_adjusted_components;
  const metricFit = clamp(
    Number(c?.metric_fit ?? player.progression_basis?.metric_fit ?? 0.5) || 0,
    0,
    1,
  );
  const age = c?.age ?? playerAge(player);
  const ageFactor = clamp(Number(c?.age_factor ?? contextAgeFactor(age)) || 1, 0.5, 1.5);
  const mvValue = player.market_value?.value_eur;
  const marketValueAvailable = Boolean(
    c?.market_value_available ?? (typeof mvValue === "number" && Number.isFinite(mvValue)),
  );
  const marketValueFactor = clamp(
    Number(c?.market_value_factor ?? contextMarketValueFactor(mvValue)) || 1,
    0.5,
    1.5,
  );
  const leagueFactor = clamp(Number(c?.league_factor ?? 1) || 1, 0.5, 1.5);
  const teamFactor = clamp(Number(c?.team_factor ?? 1) || 1, 0.5, 1.5);
  const teamStrengthIndex = clamp(
    Number(c?.team_strength_index ?? player.team_strength_index ?? 0.5) || 0.5,
    0,
    1,
  );
  const contextFactor = ageFactor * marketValueFactor * leagueFactor * teamFactor;
  const rawIndex = 100 * metricFit * contextFactor;
  const storedIndex =
    typeof player.context_adjusted_index === "number" && Number.isFinite(player.context_adjusted_index)
      ? player.context_adjusted_index
      : storedIndexFromScore(player);
  return {
    metricFit,
    age,
    ageFactor,
    marketValueAvailable,
    marketValueFactor,
    leagueFactor,
    teamFactor,
    leagueTier: Number(c?.league_tier ?? 0) || 0,
    leagueEloWeight: Number(c?.league_elo_weight ?? 1) || 1,
    teamStrengthIndex,
    contextFactor,
    contextIndex: clamp(storedIndex ?? rawIndex, 0, 100),
  };
}

function storedIndexFromScore(player: PlayerNode): number | null {
  return typeof player.context_adjusted_score === "number" && Number.isFinite(player.context_adjusted_score)
    ? clamp(player.context_adjusted_score * 100, 0, 100)
    : null;
}

/** Pesos por defecto de la capa de ajuste; se leen de meta si están presentes. */
export interface AdjustmentWeights {
  context_gap_penalty: number;
  clutch_weight: number;
  big_stage_weight: number;
  big_stage_reference: number;
  role_mismatch_penalty?: number;
}

export const DEFAULT_ADJUSTMENT_WEIGHTS: AdjustmentWeights = {
  context_gap_penalty: 0.35,
  clutch_weight: 0.06,
  big_stage_weight: 0.05,
  big_stage_reference: 50,
  role_mismatch_penalty: 0.35,
};

export interface RecommendationAdjustment {
  baseWeight: number;
  contextIndexSelf: number;
  contextIndexCandidate: number;
  /** Diferencia CAI candidato − jugador (puntos). */
  contextGap: number;
  contextMod: number;
  clutchMod: number;
  bigStageMod: number;
  roleMod: number;
  roleMismatch: boolean;
  clutchFactor: number;
  bigStageIndex: number;
  adjustedScore: number;
}

export function adjustRecommendation(
  target: PlayerNode,
  candidate: PlayerNode,
  baseWeight: number,
  weights: Partial<AdjustmentWeights> = {},
): RecommendationAdjustment {
  const w = { ...DEFAULT_ADJUSTMENT_WEIGHTS, ...weights };
  const contextIndexSelf = contextIndexFor(target);
  const contextIndexCandidate = contextIndexFor(candidate);
  const contextGap = contextIndexCandidate - contextIndexSelf;
  const gapNorm = clamp(Math.abs(contextGap) / 100, 0, 1);
  const contextMod = 1 - w.context_gap_penalty * gapNorm;
  const clutchFactor = clutchFactorFor(candidate);
  const clutchMod = 1 + w.clutch_weight * clamp((clutchFactor - 1) / 0.25, -1, 1);
  const bigStageIndex = bigStageIndexFor(candidate);
  const stageRef = w.big_stage_reference || 50;
  const bigStageMod =
    1 + w.big_stage_weight * clamp((bigStageIndex - stageRef) / stageRef, -1, 1);
  const roleMismatch = Boolean(target.role && candidate.role && target.role !== candidate.role);
  const roleMod = roleMismatch ? 1 - clamp(w.role_mismatch_penalty ?? 0.35, 0, 1) : 1;
  const adjustedScore = clamp(
    baseWeight * contextMod * clutchMod * bigStageMod * roleMod,
    0,
    1,
  );
  return {
    baseWeight,
    contextIndexSelf,
    contextIndexCandidate,
    contextGap,
    contextMod,
    clutchMod,
    bigStageMod,
    roleMod,
    roleMismatch,
    clutchFactor,
    bigStageIndex,
    adjustedScore,
  };
}

export interface AdjustedNeighbor extends NeighborLink, RecommendationAdjustment {
  candidate: PlayerNode;
  /** True cuando el peso proviene de models[key].adjusted_links reprocesado. */
  reprocessed?: boolean;
}

/**
 * Recomendaciones del modelo activo a partir de la capa reprocesada
 * (adjusted_links: contexto/CAI + Clutch + Big Stage), manteniendo visible la
 * similitud base de links. Si la capa no existe, calcula el ajuste al vuelo.
 */
export function adjustedRecommendations(
  data: ScoutingData,
  model: ModelKey,
  playerId: number,
  limit = 5,
): AdjustedNeighbor[] {
  const player = getPlayer(data, playerId);
  if (!player) return [];
  const weights = data.meta.model_adjustment?.weights ?? {};
  const modelData = getModel(data, model);
  const useReprocessed = Boolean(modelData.adjusted_links?.length);
  const baseByPair = new Map<string, number>();
  if (useReprocessed) {
    for (const link of modelData.links) {
      const key = linkPairKey(link.source, link.target);
      const previous = baseByPair.get(key);
      if (previous === undefined || link.weight > previous) baseByPair.set(key, link.weight);
    }
  }
  const sourceLinks = useReprocessed
    ? reprocessedNeighborsOf(data, model, playerId)
    : neighborsOf(data, model, playerId);
  const rows: AdjustedNeighbor[] = [];
  for (const link of sourceLinks) {
    const candidate = getPlayer(data, link.other);
    if (!candidate) continue;
    const baseWeight = useReprocessed
      ? (baseByPair.get(linkPairKey(link.source, link.target)) ?? link.weight)
      : link.weight;
    const computed = adjustRecommendation(player, candidate, baseWeight, weights);
    rows.push({
      ...link,
      candidate,
      ...computed,
      adjustedScore: useReprocessed ? clamp(link.weight, 0, 1) : computed.adjustedScore,
      reprocessed: useReprocessed,
    });
  }
  rows.sort((a, b) => b.adjustedScore - a.adjustedScore || b.baseWeight - a.baseWeight);
  return rows.slice(0, Math.max(0, limit));
}

export interface ContextComparisonRow {
  key: string;
  label: string;
  aText: string;
  bText: string;
  ratio: number;
  deltaPct: number;
  factorA: number;
  factorB: number;
}

export interface ContextComparison {
  indexA: number;
  indexB: number;
  delta: number;
  absDelta: number;
  rows: ContextComparisonRow[];
  mainDriver: string;
  verdict: string;
  factorsA: ContextFactorBreakdown;
  factorsB: ContextFactorBreakdown;
}

function safeRatio(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return 1;
  return a / b;
}

/** Comparación directa de contexto y nivel entre dos jugadores (A vs B). */
export function contextComparison(
  data: ScoutingData,
  a: PlayerNode,
  b: PlayerNode,
): ContextComparison {
  const fa = contextFactorsFor(a);
  const fb = contextFactorsFor(b);
  const rows: ContextComparisonRow[] = [
    {
      key: "metric_fit",
      label: "Rendimiento del rol",
      aText: fa.metricFit.toFixed(2),
      bText: fb.metricFit.toFixed(2),
      ratio: safeRatio(fa.metricFit, fb.metricFit),
      deltaPct: 0,
      factorA: fa.metricFit,
      factorB: fb.metricFit,
    },
    {
      key: "age",
      label: "Edad",
      aText: (() => {
        const age = playerAge(a);
        return age == null ? "n/d" : `${age} años`;
      })(),
      bText: (() => {
        const age = playerAge(b);
        return age == null ? "n/d" : `${age} años`;
      })(),
      ratio: safeRatio(fa.ageFactor, fb.ageFactor),
      deltaPct: 0,
      factorA: fa.ageFactor,
      factorB: fb.ageFactor,
    },
    {
      key: "market_value",
      label: "Valor de mercado",
      aText: fa.marketValueAvailable ? formatMarketValue(a.market_value?.value_eur ?? 0) : "Sin dato",
      bText: fb.marketValueAvailable ? formatMarketValue(b.market_value?.value_eur ?? 0) : "Sin dato",
      ratio: safeRatio(fa.marketValueFactor, fb.marketValueFactor),
      deltaPct: 0,
      factorA: fa.marketValueFactor,
      factorB: fb.marketValueFactor,
    },
    {
      key: "league",
      label: "Nivel de liga",
      aText: `${leagueName(data, a)} (T${fa.leagueTier || (data.meta.leagues[a.league_id]?.tier ?? "?")})`,
      bText: `${leagueName(data, b)} (T${fb.leagueTier || (data.meta.leagues[b.league_id]?.tier ?? "?")})`,
      ratio: safeRatio(fa.leagueFactor, fb.leagueFactor),
      deltaPct: 0,
      factorA: fa.leagueFactor,
      factorB: fb.leagueFactor,
    },
    {
      key: "team",
      label: "Fuerza del equipo (TSI)",
      aText: fa.teamStrengthIndex.toFixed(2),
      bText: fb.teamStrengthIndex.toFixed(2),
      ratio: safeRatio(fa.teamFactor, fb.teamFactor),
      deltaPct: 0,
      factorA: fa.teamFactor,
      factorB: fb.teamFactor,
    },
  ];
  for (const row of rows) row.deltaPct = (row.ratio - 1) * 100;
  const indexA = fa.contextIndex;
  const indexB = fb.contextIndex;
  const delta = indexA - indexB;
  const absDelta = Math.abs(delta);
  const mainRow = [...rows].sort(
    (r1, r2) =>
      Math.abs(Math.log(Math.max(r2.ratio, 1e-6))) -
      Math.abs(Math.log(Math.max(r1.ratio, 1e-6))),
  )[0];
  let verdict = "Contexto y nivel competitivo similares.";
  if (absDelta >= 3 && a.id !== b.id) {
    const leader = delta > 0 ? a.name : b.name;
    verdict = `${leader} tiene un índice de contexto ${absDelta.toFixed(1)} puntos mayor (${mainRow?.label.toLowerCase()} como principal diferencia).`;
  }
  return {
    indexA,
    indexB,
    delta,
    absDelta,
    rows,
    mainDriver: mainRow?.label ?? "—",
    verdict,
    factorsA: fa,
    factorsB: fb,
  };
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
