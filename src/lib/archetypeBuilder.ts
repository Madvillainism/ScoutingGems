import { normalizeLiveMetric, ROLE_AXES_LIVE } from "./data";
import type { PlayerNode, ScoutingData } from "../types/scouting";

export interface ArchetypeMatch {
  node: PlayerNode;
  affinity: number;
}

/** Ejes disponibles para construir un arquetipo de un macro-rol concreto. */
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

/** Ranking de jugadores del mismo macro-rol por afinidad al arquetipo personalizado. */
export function rankArchetypeMatches(
  data: ScoutingData,
  role: string,
  targetValues: Record<string, number>,
  limit = 5,
): ArchetypeMatch[] {
  const axes = archetypeAxesFor(role);
  if (!axes.length) return [];
  const target = archetypeTargetVector(axes, targetValues);
  const maxResults = Math.max(0, Math.floor(limit));
  if (maxResults === 0) return [];

  return data.nodes
    .filter((node) => node.role === role)
    .map((node) => {
      const vector = axes.map((key) => normalizeLiveMetric(data, node, key, "raw"));
      return { node, affinity: archetypeAffinity(vector, target) };
    })
    .sort((a, b) => b.affinity - a.affinity)
    .slice(0, maxResults);
}
