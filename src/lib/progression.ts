import {
  bigStageIndexFor,
  clutchFactorFor,
  contextFactorsFor,
  playerAge,
} from "./data";
import type { PlayerNode, ProgressionMethod } from "../types/scouting";

export interface ProgressionPoint {
  year: number;
  age: number | null;
  /** Nivel proyectado 0..100. */
  index: number;
  low: number;
  high: number;
}

export interface ProgressionResult {
  points: ProgressionPoint[];
  currentAge: number | null;
  ageMissing: boolean;
  reliability: number;
  baseIndex: number;
  /** Desglose de la capa de contexto, Clutch y Big Stage aplicada al índice base. */
  contextIndex: number;
  contextFactor: number;
  ageFactor: number;
  marketValueFactor: number;
  leagueFactor: number;
  teamFactor: number;
  clutchFactor: number;
  clutchMod: number;
  bigStageIndex: number;
  bigStageMod: number;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Tasa anual de desarrollo/declive asociada a la edad (aproximación general). */
export function ageGrowthRate(age: number): number {
  if (age <= 20) return 0.055;
  if (age <= 23) return 0.04;
  if (age <= 26) return 0.022;
  if (age <= 28) return 0.004;
  if (age <= 30) return -0.015;
  if (age <= 32) return -0.03;
  return -0.055;
}

/**
 * Proyección transparente a 3 años desde la fecha actual.
 *
 * Nivel actual (0..100):
 *   100 * (0.60 * metric_fit + 0.20 * archetype_fit + 0.20 * style_fit)
 *       * (0.90 + 0.10 * minutes_reliability)
 *       * contextFactor (edad × valor de mercado × liga × equipo)
 *       * (1 + 0.08 * clip((clutch - 1) / 0.25, -1, 1))
 *       * (0.97 + 0.06 * BSI / 100)
 *
 * Cada año se aplica una tasa de edad modulada por el ajuste táctico
 * (0.70 + 0.30 * style_fit). La banda de incertidumbre crece con el horizonte,
 * con la falta de minutos y con la ausencia de fecha de nacimiento.
 */
export function projectProgression(
  player: PlayerNode,
  method?: ProgressionMethod,
  now: Date = new Date(),
): ProgressionResult {
  const basis = player.progression_basis ?? {
    metric_fit: 0.5,
    archetype_fit: player.archetype_confidence ?? 0.5,
    style_fit: player.style_fit ?? 0.5,
    minutes_reliability: clamp(player.minutes / 1800, 0, 1),
  };
  const metricFit = clamp(Number(basis.metric_fit) || 0, 0, 1);
  const archetypeFit = clamp(Number(basis.archetype_fit) || 0, 0, 1);
  const styleFit = clamp(Number(basis.style_fit) || 0, 0, 1);
  const reliability = clamp(Number(basis.minutes_reliability) || 0, 0, 1);

  const ctx = contextFactorsFor(player);
  const clutchFactor = clutchFactorFor(player);
  const clutchMod = 1 + 0.08 * clamp((clutchFactor - 1) / 0.25, -1, 1);
  const bigStageIndex = bigStageIndexFor(player, 50);
  const bigStageMod = 0.97 + 0.06 * clamp(bigStageIndex / 100, 0, 1);

  const rawBase = 0.6 * metricFit + 0.2 * archetypeFit + 0.2 * styleFit;
  const baseIndex = clamp(
    rawBase *
      (0.9 + 0.1 * reliability) *
      ctx.contextFactor *
      clutchMod *
      bigStageMod *
      100,
    0,
    100,
  );
  const age = playerAge(player, now);
  const horizon = Math.max(0, Math.round(method?.horizon_years ?? 3));
  const growthMod = 0.7 + 0.3 * styleFit;

  const points: ProgressionPoint[] = [];
  let index = baseIndex;
  for (let year = 0; year <= horizon; year++) {
    if (year > 0) {
      const targetAge = age == null ? null : age + year;
      // Sin fecha de nacimiento la curva se mantiene plana (sin señal de edad).
      const rate = targetAge == null ? 0 : ageGrowthRate(targetAge);
      index = clamp(index * (1 + rate * growthMod), 0, 98);
    }
    const band =
      (0.018 + 0.034 * year) * (1.15 - 0.35 * reliability) * (age == null ? 1.5 : 1) * 100;
    points.push({
      year,
      age: age == null ? null : age + year,
      index: Math.round(index * 10) / 10,
      low: Math.max(0, Math.round((index - band) * 10) / 10),
      high: Math.min(100, Math.round((index + band) * 10) / 10),
    });
  }
  return {
    points,
    currentAge: age,
    ageMissing: age == null,
    reliability,
    baseIndex,
    contextIndex: ctx.contextIndex,
    contextFactor: ctx.contextFactor,
    ageFactor: ctx.ageFactor,
    marketValueFactor: ctx.marketValueFactor,
    leagueFactor: ctx.leagueFactor,
    teamFactor: ctx.teamFactor,
    clutchFactor,
    clutchMod,
    bigStageIndex,
    bigStageMod,
  };
}
