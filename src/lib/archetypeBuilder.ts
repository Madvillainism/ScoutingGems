import { METRIC_LABELS, normalizeLiveMetric, ROLE_AXES_LIVE } from "./data";
import type { PlayerNode, ScoutingData } from "../types/scouting";

export interface BuilderMetric {
  key: string;
  label: string;
  kind: "base" | "display";
}

/** 14 ejes disponibles al crear un arquetipo personalizado (≥ 10 solicitados). */
export const BUILDER_METRICS: BuilderMetric[] = [
  { key: "passes_completed", label: "Pases/90", kind: "base" },
  { key: "progressive_passes", label: "Pases prog./90", kind: "base" },
  { key: "dribbles_completed", label: "Regates/90", kind: "base" },
  { key: "key_passes", label: "Pases clave/90", kind: "base" },
  { key: "xa", label: "xA/90", kind: "base" },
  { key: "np_xg", label: "npxG/90", kind: "base" },
  { key: "shots_on_target", label: "Remates a puerta/90", kind: "base" },
  { key: "tackles_won", label: "Entradas ganadas/90", kind: "base" },
  { key: "interceptions", label: "Intercepciones/90", kind: "base" },
  { key: "clearances", label: "Despejes/90", kind: "base" },
  { key: "shots_p90", label: "Remates/90", kind: "display" },
  { key: "xg_p90", label: "xG/90", kind: "display" },
  { key: "progressive_carries_p90", label: "Conducciones prog./90", kind: "display" },
  { key: "final_third_passes_p90", label: "Pases al último tercio/90", kind: "display" },
];

export const CUSTOM_ARCHETYPES_STORAGE_KEY = "scouting-custom-archetypes";

export interface SavedArchetype {
  id: string;
  name: string;
  role: string;
  targets: Record<string, number>;
  createdAt: string;
}

export interface ArchetypeMatch {
  node: PlayerNode;
  affinity: number;
}

const displayBoundsCache = new WeakMap<ScoutingData, Map<string, { min: number; max: number }>>();

function boundsForDisplayMetrics(data: ScoutingData): Map<string, { min: number; max: number }> {
  const cached = displayBoundsCache.get(data);
  if (cached) return cached;
  const bounds = new Map<string, { min: number; max: number }>();
  for (const metric of BUILDER_METRICS) {
    if (metric.kind !== "display") continue;
    const values = data.nodes
      .map((node) => {
        const raw = (node as unknown as Record<string, unknown>)[metric.key];
        const value = typeof raw === "number" ? raw : Number(raw ?? 0);
        return Number.isFinite(value) ? value : 0;
      })
      .sort((a, b) => a - b);
    const min = values[0] ?? 0;
    const max = values[Math.floor(values.length * 0.98)] ?? min + 1;
    bounds.set(metric.key, { min, max: max > min ? max : min + 1 });
  }
  displayBoundsCache.set(data, bounds);
  return bounds;
}

/** Normaliza una métrica del constructor al rango 0..1 usando los bounds reales del dataset. */
export function normalizeBuilderMetric(
  data: ScoutingData,
  node: PlayerNode,
  metric: BuilderMetric,
): number {
  if (metric.kind === "base") {
    return normalizeLiveMetric(data, node, metric.key, "raw");
  }
  const bounds = boundsForDisplayMetrics(data).get(metric.key);
  const raw = (node as unknown as Record<string, unknown>)[metric.key];
  const value = typeof raw === "number" ? raw : Number(raw ?? 0);
  if (!bounds || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, (value - bounds.min) / (bounds.max - bounds.min)));
}

/** Ejes del radar rápido por macro-rol; vacío si el rol no existe. */
export function archetypeAxesFor(
  role: string | null | undefined,
  axesByRole: Record<string, string[]> = ROLE_AXES_LIVE,
): string[] {
  if (!role) return [];
  const axes = axesByRole[role];
  return Array.isArray(axes) && axes.length ? [...axes] : [];
}

/** Los sliders se mueven en 0..100; cualquier valor ausente o inválido equivale a 50. */
export function normalizeTargetValue(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return 50;
  return Math.max(0, Math.min(100, numeric));
}

export function archetypeTargetVector(
  axes: string[],
  targetValues: Record<string, number>,
): number[] {
  return axes.map((key) => normalizeTargetValue(targetValues[key]) / 100);
}

/** Afinidad 0..1 = 1 − RMSE entre el vector normalizado del jugador y el objetivo. */
export function archetypeAffinity(vector: number[], target: number[]): number {
  const length = Math.min(vector.length, target.length);
  if (length <= 0) return 0;
  let squaredError = 0;
  for (let i = 0; i < length; i += 1) {
    const value = Number.isFinite(vector[i]) ? Math.max(0, Math.min(1, vector[i])) : 0;
    const goal = Number.isFinite(target[i]) ? Math.max(0, Math.min(1, target[i])) : 0.5;
    squaredError += (value - goal) ** 2;
  }
  const rmse = Math.sqrt(squaredError / length);
  return Math.max(0, Math.min(1, 1 - rmse));
}

/**
 * Ranking de jugadores por afinidad a un objetivo. Sin `metrics` usa los 6 ejes
 * del macro-rol; con `metrics` usa el catálogo completo del creador (14 ejes).
 * `role = "ALL"` busca en todos los macro-roles.
 */
export function rankArchetypeMatches(
  data: ScoutingData,
  role: string,
  targetValues: Record<string, number>,
  limit = 5,
  metrics?: BuilderMetric[],
): ArchetypeMatch[] {
  const metricList = metrics?.length
    ? metrics
    : archetypeAxesFor(role).map((key) => ({
        key,
        label: METRIC_LABELS[key] ?? key,
        kind: "base" as const,
      }));
  if (!metricList.length) return [];
  const target = archetypeTargetVector(
    metricList.map((m) => m.key),
    targetValues,
  );
  const maxResults = Math.max(0, Math.floor(limit));
  if (maxResults === 0) return [];

  return data.nodes
    .filter((node) => role === "ALL" || node.role === role)
    .map((node) => {
      const vector = metricList.map((metric) => normalizeBuilderMetric(data, node, metric));
      return { node, affinity: archetypeAffinity(vector, target) };
    })
    .sort((a, b) => b.affinity - a.affinity)
    .slice(0, maxResults);
}

const KNOWN_METRIC_KEYS = new Set(BUILDER_METRICS.map((m) => m.key));

/** Valida y sanea un arquetipo leído de localStorage o importado. */
export function validateSavedArchetype(raw: unknown, validRoles: string[] = []): SavedArchetype | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const name = typeof item.name === "string" ? item.name.trim().slice(0, 60) : "";
  if (!name) return null;
  const role =
    typeof item.role === "string" && (item.role === "ALL" || validRoles.includes(item.role))
      ? item.role
      : "ALL";
  const rawTargets = item.targets && typeof item.targets === "object"
    ? (item.targets as Record<string, unknown>)
    : {};
  const targets: Record<string, number> = {};
  for (const metric of BUILDER_METRICS) {
    targets[metric.key] = normalizeTargetValue(rawTargets[metric.key]);
  }
  for (const [key, value] of Object.entries(rawTargets)) {
    if (KNOWN_METRIC_KEYS.has(key)) targets[key] = normalizeTargetValue(value);
  }
  return {
    id: typeof item.id === "string" && item.id ? item.id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    role,
    targets,
    createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function loadSavedArchetypes(
  storage?: StorageLike | null,
  validRoles: string[] = [],
): SavedArchetype[] {
  const store = storage === undefined
    ? (typeof window !== "undefined" ? window.localStorage : null)
    : storage;
  if (!store) return [];
  try {
    const raw = store.getItem(CUSTOM_ARCHETYPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => validateSavedArchetype(item, validRoles))
      .filter((item): item is SavedArchetype => item !== null);
  } catch {
    return [];
  }
}

export function saveCustomArchetypes(
  archetypes: SavedArchetype[],
  storage?: StorageLike | null,
): void {
  const store = storage === undefined
    ? (typeof window !== "undefined" ? window.localStorage : null)
    : storage;
  if (!store) return;
  try {
    store.setItem(CUSTOM_ARCHETYPES_STORAGE_KEY, JSON.stringify(archetypes));
  } catch {
    // Ignora cuotas o modo privado sin romper la interfaz.
  }
}
