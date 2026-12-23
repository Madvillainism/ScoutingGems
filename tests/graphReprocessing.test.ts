import { describe, expect, it } from "vitest";
import graphData from "../src/data/scouting_graph_data.json";
import {
  adjustRecommendation,
  adjustedRecommendations,
  neighborsOf,
  reprocessedNeighborsOf,
} from "../src/lib/data";
import type { ModelKey, PlayerNode, ScoutingData } from "../src/types/scouting";

const data = graphData as unknown as ScoutingData;
const modelKeys = Object.keys(data.models) as ModelKey[];
const nodeById = new Map(data.nodes.map((node) => [node.id, node]));
const weights = data.meta.model_adjustment!.weights;

function expectedAdjustedWeight(sourceId: number, targetId: number, base: number): number {
  const source = nodeById.get(sourceId)!;
  const target = nodeById.get(targetId)!;
  const contextMod =
    1 - weights.context_gap_penalty * Math.abs(target.context_adjusted_index! - source.context_adjusted_index!) / 100;
  const clutchMod =
    1 + weights.clutch_weight * Math.max(-1, Math.min(1, (target.clutch_factor! - 1) / 0.25));
  const stageMod =
    1 +
    weights.big_stage_weight *
      Math.max(-1, Math.min(1, (target.big_stage_index! - weights.big_stage_reference) / weights.big_stage_reference));
  return Math.max(0, Math.min(1, base * contextMod * clutchMod * stageMod));
}

function baseTop5(model: ModelKey, playerId: number): number[] {
  return neighborsOf(data, model, playerId)
    .slice(0, 5)
    .map((link) => link.other);
}

describe("Reprocesamiento de los scouting graphs", () => {
  it("conserva los pares base y añade adjusted_links válido en los cuatro modelos", () => {
    expect(modelKeys).toEqual(["cosine_baseline", "umap_clustering", "graphsage", "lightgcn"]);
    for (const key of modelKeys) {
      const model = data.models[key];
      expect(model.links.length).toBeGreaterThan(0);
      expect(model.adjusted_links).toHaveLength(model.links.length);
      for (let i = 0; i < model.links.length; i += 1) {
        expect(model.adjusted_links![i].source).toBe(model.links[i].source);
        expect(model.adjusted_links![i].target).toBe(model.links[i].target);
        expect(model.adjusted_links![i].weight).toBeGreaterThanOrEqual(0);
        expect(model.adjusted_links![i].weight).toBeLessThanOrEqual(1);
      }
    }
  });

  it("calcula cada peso ajustado con CAI (edad/valor de mercado/liga/TSI), Clutch y Big Stage", () => {
    for (const key of modelKeys) {
      const { links, adjusted_links } = data.models[key];
      for (let i = 0; i < links.length; i += 1) {
        const expected = expectedAdjustedWeight(links[i].source, links[i].target, links[i].weight);
        expect(adjusted_links![i].weight).toBeCloseTo(expected, 5);
      }
    }
  });

  it("reordena de forma efectiva el Top-5 frente al grafo base", () => {
    const summary = data.meta.graph_reprocessing!.per_model!;
    for (const key of modelKeys) {
      expect(summary[key].links).toBe(data.models[key].links.length);
      expect(summary[key].top5_changed_pct).toBeGreaterThan(70);
      let changed = 0;
      for (const node of data.nodes) {
        const base = baseTop5(key, node.id);
        const adjusted = reprocessedNeighborsOf(data, key, node.id)
          .slice(0, 5)
          .map((link) => link.other);
        if (base.join(",") !== adjusted.join(",")) changed += 1;
      }
      expect(changed / data.nodes.length).toBeGreaterThan(0.7);
    }
  });

  it("las recomendaciones Top-5 usan adjusted_links y conservan la similitud base", () => {
    const lamine = data.nodes.find((node) => node.name === "Lamine Yamal")!;
    for (const key of modelKeys) {
      const recs = adjustedRecommendations(data, key, lamine.id, 5);
      expect(recs).toHaveLength(5);
      const expectedIds = reprocessedNeighborsOf(data, key, lamine.id)
        .slice(0, 5)
        .map((link) => link.other);
      expect(recs.map((rec) => rec.other)).toEqual(expectedIds);
      for (const rec of recs) {
        expect(rec.reprocessed).toBe(true);
        expect(rec.adjustedScore).toBeCloseTo(rec.weight, 5);
        expect(rec.baseWeight).toBeGreaterThanOrEqual(rec.adjustedScore - 1e-5);
        expect(rec.contextMod).toBeGreaterThan(0);
        expect(rec.clutchMod).toBeGreaterThan(0);
        expect(rec.bigStageMod).toBeGreaterThan(0);
      }
      expect(baseTop5(key, lamine.id)).not.toEqual(recs.map((rec) => rec.other));
    }
  });

  it("edad, valor de mercado, CAI, Clutch y Big Stage modifican la puntuación de un candidato", () => {
    const base: PlayerNode = {
      ...data.nodes[0],
      context_adjusted_index: 50,
      clutch_factor: 1,
      big_stage_index: 50,
    };
    const strongContext: PlayerNode = {
      ...base,
      context_adjusted_index: 80,
      clutch_factor: 1.15,
      big_stage_index: 80,
    };
    const weakContext: PlayerNode = {
      ...base,
      context_adjusted_index: 30,
      clutch_factor: 0.9,
      big_stage_index: 25,
    };
    const strong = adjustRecommendation(base, strongContext, 0.9, weights);
    const weak = adjustRecommendation(base, weakContext, 0.9, weights);
    expect(strong.adjustedScore).toBeGreaterThan(weak.adjustedScore);
    expect(strong.contextGap).toBe(30);
    expect(weak.contextGap).toBe(-20);
    expect(strong.clutchMod).toBeGreaterThan(1);
    expect(weak.clutchMod).toBeLessThan(1);
    expect(strong.bigStageMod).toBeGreaterThan(weak.bigStageMod);
  });

  it("Aston Villa sustituye a PSG en los estilos tácticos populares", () => {
    const popular = data.meta.popular_teams ?? [];
    expect(popular.map((team) => team.display_name)).toEqual([
      "Real Madrid",
      "Barcelona",
      "Liverpool",
      "Aston Villa",
    ]);
    expect(popular.some((team) => team.display_name === "PSG")).toBe(false);
    for (const team of popular) {
      expect(team.available).toBe(true);
      expect(team.style).toBeTruthy();
      expect(team.style!.label).toBe(data.meta.team_styles![team.key].label);
      expect(team.style!.scores).toEqual(data.meta.team_styles![team.key].scores);
    }
    expect(data.meta.enrichment?.team_styles?.note).not.toContain("PSG");
  });
});
