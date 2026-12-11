import {
  axesForLiveRole,
  liveBounds,
  METRIC_KEYS,
  METRIC_LABELS,
  ROLE_AXES_LIVE,
} from "../lib/data";
import type { ScoutingData } from "../types/scouting";

export interface Player {
  id: number;
  name: string;
  team: string;
  position: string;
  role?: string;
  minutes: number;
  // Claves heredadas (presentes pero a 0 en el dataset 2025/26).
  pass_acc: number;
  passes_p90: number;
  prog_passes_p90: number;
  crosses_p90: number;
  key_passes_p90: number;
  carries_p90: number;
  def_actions_p90: number;
  shots_p90: number;
  clearances_p90: number;
  interceptions_p90: number;
  // Claves reales del dataset 2025/26 (por 90 minutos salvo xA / npxG).
  passes_completed: number;
  progressive_passes: number;
  dribbles_completed: number;
  key_passes: number;
  xa: number;
  np_xg: number;
  shots_on_target: number;
  tackles_won: number;
  interceptions: number;
  clearances: number;
  x?: number;
  y?: number;
  mirrored?: boolean;
}

export interface Link {
  source: number | string;
  target: number | string;
  weight: number;
}

export interface Bounds {
  [key: string]: { min: number; max: number };
}

export interface GraphData {
  meta?: {
    roles?: string[];
    role_colors?: Record<string, string>;
    axes?: { key: string; label: string }[];
    role_axes?: Record<string, { key: string; label: string }[]>;
    [key: string]: unknown;
  };
  bounds?: { by_role?: Record<string, Bounds>; global?: Bounds };
  models?: Record<string, unknown>;
  nodes: Player[];
  links: Link[];
}

/** Ejes reales del dataset 2025/26, con etiquetas del centro de métricas. */
export const AXES: { key: string; label: string }[] = METRIC_KEYS.map((key) => ({
  key,
  label: METRIC_LABELS[key] ?? key,
}));

/** Ejes valorables por macro-rol (alias de las claves reales por rol). */
export const DEFAULT_ROLE_AXES: Record<string, string[]> = ROLE_AXES_LIVE;

/** Lectura tolerante de una métrica: admite nodos del grafo y jugadores locales. */
function metricNumber(player: Player, key: string): number {
  const raw = (player as unknown as Record<string, unknown>)[key] ?? 0;
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

/**
 * Ejes del radar para un macro-rol. Se delega en el helper de métricas vivas,
 * que descarta las claves heredadas a 0 del JSON 2025/26.
 */
export function axesForRole(
  _data: GraphData,
  role?: string,
): { key: string; label: string }[] {
  return axesForLiveRole(role);
}

/** Rangos de los ejes calculados sobre un conjunto de jugadores. */
export function computeBounds(nodes: Player[]): Bounds {
  const b: Bounds = {};
  for (const key of METRIC_KEYS) {
    if (!nodes.length) {
      b[key] = { min: 0, max: 1 };
      continue;
    }
    const vals = nodes.map((n) => metricNumber(n, key));
    b[key] = { min: Math.min(...vals), max: Math.max(...vals) };
  }
  return b;
}

/**
 * Bounds reales del macro-rol: `liveBounds` rechaza los rangos 0..1 heredados
 * y calcula min/max sobre los valores vivos de los nodos de ese rol.
 */
export function boundsForRole(data: GraphData, role?: string): Bounds {
  const liveData = data as unknown as ScoutingData;
  const liveRole = role ?? "";
  const bounds: Bounds = {};
  for (const key of METRIC_KEYS) {
    bounds[key] = liveBounds(liveData, liveRole, key);
  }
  return bounds;
}

export function normalize(val: number, key: string, bounds: Bounds): number {
  const min = bounds[key]?.min ?? 0;
  const max = bounds[key]?.max ?? 1;
  if (max === min) return 0.5;
  const value = Number.isFinite(val) ? val : min;
  return Math.max(0.08, Math.min(1, (value - min) / (max - min)));
}

export function cosineSimilarity(a: Player, b: Player, bounds: Bounds): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const ax of AXES) {
    const va = normalize(metricNumber(a, ax.key), ax.key, bounds);
    const vb = normalize(metricNumber(b, ax.key), ax.key, bounds);
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function topNeighbors(
  player: Player,
  nodes: Player[],
  bounds: Bounds,
  n = 5,
  role?: string,
) {
  const pool = role ? nodes.filter((nd) => nd.role === role) : nodes;
  return pool
    .map((nd) => ({ node: nd, sim: cosineSimilarity(player, nd, bounds) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, n);
}

export function edgeWeight(source: number, target: number, links: Link[]): number | null {
  const l = links.find(
    (e) => Number(e.source) === source && Number(e.target) === target,
  );
  if (l) return l.weight;
  const l2 = links.find(
    (e) => Number(e.target) === source && Number(e.source) === target,
  );
  return l2 ? l2.weight : null;
}

export function roleColor(data: GraphData, role?: string): string {
  return (role && data.meta?.role_colors?.[role]) || "#64748b";
}

export function rolesIn(data: GraphData): string[] {
  return data.meta?.roles ?? [...new Set(data.nodes.map((n) => n.role ?? ""))].filter(Boolean);
}
