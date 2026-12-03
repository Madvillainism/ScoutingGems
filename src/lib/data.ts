import type {
  GraphLink,
  MetricKey,
  ModelData,
  ModelKey,
  PlayerNode,
  ScoutingData,
} from "../types/scouting";

const CACHE_KEY = "__scoutingData";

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
  const bounds = data.bounds.by_role[player.role]?.[key] ?? { min: 0, max: 1 };
  const span = bounds.max - bounds.min || 1;
  const value = Number(player[key] ?? 0);
  return Math.max(0, Math.min(1, (value - bounds.min) / span));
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
  const normalized = normalizeMetric(player, key, data);
  if (mode === "raw") return normalized;
  return Math.max(0, Math.min(1, normalized * contextMultiplier(data, player)));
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
