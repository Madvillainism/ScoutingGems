import { describe, expect, it } from "vitest";
import graphData from "../src/data/scouting_graph_data.json";
import type { ScoutingData } from "../src/types/scouting";

const data = graphData as unknown as ScoutingData;
const nodes = data.nodes;

describe("Reprocesamiento de edad, valor de mercado y capas de contexto", () => {
  it("mantiene la cobertura esperada tras cruzar Wikidata y Transfermarkt", () => {
    const enrichment = data.meta.enrichment as
      | {
          ages?: { coverage?: number; total?: number };
          market_values?: { coverage?: number; total?: number };
        }
      | undefined;
    expect(nodes).toHaveLength(1752);
    expect(enrichment?.ages?.total).toBe(1752);
    expect(enrichment?.ages?.coverage).toBe(1572);
    expect(enrichment?.market_values?.total).toBe(1752);
    expect(enrichment?.market_values?.coverage).toBe(1053);
  });

  it("recupera edades con nombres en otro orden y confirma el club o la temporada", () => {
    const recovered = [
      "Paik Seung-Ho",
      "Bae Jun-Ho",
      "Djene Dakonam",
      "Kim Min-Su",
      "Eom Ji-Sung",
      "Hwang Hee-Chan",
      "Yang Min-Hyeok",
    ];
    for (const name of recovered) {
      const node = nodes.find((item) => item.name === name);
      expect(node, name).toBeDefined();
      expect(node!.date_of_birth).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(node!.age_source).toBe("transfermarkt");
      expect(["alta", "media"]).toContain(node!.age_confidence);
    }
  });

  it("empareja valores de mercado recientes por nombre y fecha de nacimiento", () => {
    const recentThreshold = "2025-07-01";
    for (const node of nodes) {
      if (!node.market_value) continue;
      expect(node.market_value.value_eur).toBeGreaterThan(0);
      expect(node.market_value.as_of >= recentThreshold).toBe(true);
      expect(node.market_value.used_in_models).toBe(false);
    }
    const xavi = nodes.find((node) => node.name === "Xavi Simons");
    const brennan = nodes.find((node) => node.name === "Brennan Johnson");
    expect(xavi?.market_value?.value_eur).toBe(40_000_000);
    expect(brennan?.market_value?.value_eur).toBe(30_000_000);
  });

  it("mantiene CAI, Clutch y Big Stage válidos y no altera los modelos base", () => {
    for (const node of nodes) {
      expect(node.context_adjusted_index).toBeGreaterThanOrEqual(0);
      expect(node.context_adjusted_index).toBeLessThanOrEqual(100);
      expect(node.clutch_factor).toBeGreaterThanOrEqual(0.75);
      expect(node.clutch_factor).toBeLessThanOrEqual(1.25);
      expect(node.big_stage_index).toBeGreaterThanOrEqual(0);
      expect(node.big_stage_index).toBeLessThanOrEqual(100);
      expect(node.context_adjusted_components).toBeTruthy();
      expect(node.clutch_components).toBeTruthy();
    }
    const lamine = nodes.find((node) => node.name === "Lamine Yamal");
    const carracedo = nodes.find((node) => node.name === "Cristian Carracedo");
    expect(lamine?.context_adjusted_index).toBeGreaterThan(90);
    expect(carracedo?.context_adjusted_index).toBeGreaterThan(50);
    expect(lamine!.context_adjusted_index! - carracedo!.context_adjusted_index!).toBeGreaterThan(30);
    for (const key of ["cosine_baseline", "umap_clustering", "graphsage", "lightgcn"] as const) {
      expect(data.models[key].links.length).toBeGreaterThan(0);
      expect(data.models[key].metrics).toBeTruthy();
    }
  });
});
