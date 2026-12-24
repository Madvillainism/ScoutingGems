import { describe, expect, it } from "vitest";
import graphData from "../src/data/scouting_graph_data.json";
import {
  archetypeAffinity,
  archetypeAxesFor,
  archetypeTargetVector,
  BUILDER_METRICS,
  CUSTOM_ARCHETYPES_STORAGE_KEY,
  loadSavedArchetypes,
  normalizeBuilderMetric,
  normalizeTargetValue,
  rankArchetypeMatches,
  saveCustomArchetypes,
  validateSavedArchetype,
} from "../src/lib/archetypeBuilder";
import { METRIC_LABELS, normalizeLiveMetric, ROLE_AXES_LIVE } from "../src/lib/data";
import type { ScoutingData } from "../src/types/scouting";

const data = graphData as unknown as ScoutingData;

describe("Constructor de arquetipo personalizado", () => {
  it("expone 6 ejes reales por macro-rol y ninguno para roles desconocidos", () => {
    for (const role of data.meta.roles) {
      const axes = archetypeAxesFor(role);
      expect(axes.length).toBe(6);
      expect(axes).toEqual(ROLE_AXES_LIVE[role]);
      for (const key of axes) expect(METRIC_LABELS[key]).toBeTruthy();
    }
    expect(archetypeAxesFor("ALL")).toEqual([]);
    expect(archetypeAxesFor("Rol inexistente")).toEqual([]);
    expect(archetypeAxesFor(null)).toEqual([]);
  });

  it("normaliza los sliders 0..100 con 50 por defecto y recorta fuera de rango", () => {
    expect(normalizeTargetValue(undefined)).toBe(50);
    expect(normalizeTargetValue("no-numero")).toBe(50);
    expect(normalizeTargetValue(Number.NaN)).toBe(50);
    expect(normalizeTargetValue(-20)).toBe(0);
    expect(normalizeTargetValue(140)).toBe(100);
    expect(normalizeTargetValue("75")).toBe(75);

    const axes = ["passes_completed", "xa"];
    expect(archetypeTargetVector(axes, { passes_completed: 100 })).toEqual([1, 0.5]);
    expect(archetypeTargetVector(axes, { passes_completed: -10, xa: 250 })).toEqual([0, 1]);
  });

  it("calcula afinidad 0..1 como 1 − RMSE y maneja vectores vacíos", () => {
    expect(archetypeAffinity([0.5, 0.5], [0.5, 0.5])).toBeCloseTo(1, 10);
    expect(archetypeAffinity([0, 1], [1, 0])).toBe(0);
    expect(archetypeAffinity([1, 1], [0, 0])).toBe(0);
    expect(archetypeAffinity([0.2, 0.8], [0.4, 0.6])).toBeCloseTo(1 - Math.sqrt(0.04), 10);
    expect(archetypeAffinity([], [])).toBe(0);
    // Los valores fuera de rango se recortan antes de calcular la distancia.
    expect(archetypeAffinity([1.4, -0.2], [1, 0])).toBeCloseTo(1, 10);
  });

  it("ordena los 5 mejores perfiles del rol por afinidad descendente", () => {
    const role = "Attacking Midfielder / Winger";
    const results = rankArchetypeMatches(data, role, {}, 5);
    const roleCount = data.nodes.filter((node) => node.role === role).length;
    expect(roleCount).toBeGreaterThan(5);
    expect(results).toHaveLength(5);
    for (const result of results) {
      expect(result.node.role).toBe(role);
      expect(result.affinity).toBeGreaterThanOrEqual(0);
      expect(result.affinity).toBeLessThanOrEqual(1);
    }
    for (let i = 1; i < results.length; i += 1) {
      expect(results[i - 1].affinity).toBeGreaterThanOrEqual(results[i].affinity);
    }
  });

  it("devuelve vacío si el rol no tiene ejes o el límite es 0", () => {
    expect(rankArchetypeMatches(data, "Rol inexistente", {}, 5)).toEqual([]);
    expect(rankArchetypeMatches(data, "Forward", {}, 0)).toEqual([]);
  });

  it("un objetivo calibrado con el perfil real de un jugador lo sitúa en la cima", () => {
    const role = "Defensive/Central Midfielder";
    const targetNode = data.nodes.find((node) => node.name === "Rodri");
    expect(targetNode).toBeDefined();
    expect(targetNode!.role).toBe(role);

    const axes = archetypeAxesFor(role);
    const targetValues = Object.fromEntries(
      axes.map((key) => [key, normalizeLiveMetric(data, targetNode!, key, "raw") * 100]),
    );
    const results = rankArchetypeMatches(data, role, targetValues, 15);
    expect(results[0].node.id).toBe(targetNode!.id);
    expect(results[0].affinity).toBeCloseTo(1, 6);
  });

  it("el creador reordena los perfiles cuando se mueven los ejes objetivo", () => {
    const role = "Forward";
    const axes = archetypeAxesFor(role);
    const lowTargets = Object.fromEntries(axes.map((key) => [key, 0]));
    const highTargets = Object.fromEntries(axes.map((key) => [key, 100]));
    const low = rankArchetypeMatches(data, role, lowTargets, 5);
    const high = rankArchetypeMatches(data, role, highTargets, 5);
    expect(low).toHaveLength(5);
    expect(high).toHaveLength(5);
    expect(low.map((r) => r.node.id)).not.toEqual(high.map((r) => r.node.id));
    expect(low[0].affinity).toBeGreaterThan(low[4].affinity);
    expect(high[0].affinity).toBeGreaterThan(high[4].affinity);
    const neutral = rankArchetypeMatches(data, role, {}, 5);
    expect(neutral).toHaveLength(5);
  });

  it("el creador ofrece al menos 10 métricas y normaliza métricas base y ampliadas", () => {
    expect(BUILDER_METRICS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(BUILDER_METRICS.map((m) => m.key)).size).toBe(BUILDER_METRICS.length);
    const node = data.nodes.find((n) => n.name === "Erling Haaland") ?? data.nodes[0];
    for (const metric of BUILDER_METRICS) {
      const value = normalizeBuilderMetric(data, node, metric);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it("un arquetipo «Cazador de área» prioriza delanteros con alto remate y xG", () => {
    const targets = Object.fromEntries(BUILDER_METRICS.map((m) => [m.key, 20]));
    for (const key of ["shots_p90", "shots_on_target", "xg_p90", "np_xg", "final_third_passes_p90"]) {
      targets[key] = 100;
    }
    const ranked = rankArchetypeMatches(data, "ALL", targets, 10, BUILDER_METRICS);
    expect(ranked).toHaveLength(10);
    const top5 = ranked.slice(0, 5);
    expect(top5.every((r) => r.node.display_stats && (r.node.display_stats.shots_p90 ?? 0) > 2)).toBe(true);
    expect(top5.map((r) => r.node.role)).toContain("Forward");
    for (let i = 1; i < ranked.length; i += 1) {
      expect(ranked[i - 1].affinity).toBeGreaterThanOrEqual(ranked[i].affinity);
    }
  });

  it("guarda, valida y recupera arquetipos con nombre propio en localStorage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    const targets = Object.fromEntries(BUILDER_METRICS.map((m) => [m.key, 50]));
    targets.shots_p90 = 100;
    targets.xg_p90 = 95;
    const item = validateSavedArchetype(
      { name: "  Cazador de área  ", role: "ALL", targets, createdAt: "2026-12-24T00:00:00Z" },
      data.meta.roles,
    );
    expect(item).not.toBeNull();
    expect(item!.name).toBe("Cazador de área");
    expect(item!.targets.shots_p90).toBe(100);
    expect(item!.targets.xg_p90).toBe(95);
    expect(validateSavedArchetype({ name: "   " })).toBeNull();

    saveCustomArchetypes([item!], storage);
    expect(store.has(CUSTOM_ARCHETYPES_STORAGE_KEY)).toBe(true);
    const loaded = loadSavedArchetypes(storage, data.meta.roles);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe("Cazador de área");
    expect(loaded[0].targets).toEqual(item!.targets);

    store.set(CUSTOM_ARCHETYPES_STORAGE_KEY, "{malformed");
    expect(loadSavedArchetypes(storage, data.meta.roles)).toEqual([]);
  });

  it("Foden y Güler no quedan como mediocentro de contención ni en rol defensivo", () => {
    for (const name of ["Phil Foden", "Arda Guler"]) {
      const node = data.nodes.find((n) => n.name === name)!;
      expect(node.role).toBe("Attacking Midfielder / Winger");
      expect(node.role_nominal).toBe("Defensive/Central Midfielder");
      expect(node.role_adjusted).toBe(true);
      expect(node.archetype_label).not.toBe("Mediocentro de contención");
      expect(node.archetype_role).toBe("Attacking Midfielder / Winger");
    }
  });

  it("los mapas de calor guardan porcentajes 3×3 reales que suman ~100%", () => {
    const gridMeta = data.meta.spatial_grid!;
    expect(gridMeta.columns).toEqual(["Defensive Third", "Middle Third", "Final Third"]);
    expect(gridMeta.fields).toEqual(["origin_grid_pct", "target_grid_pct"]);
    for (const node of data.nodes) {
      const origin = (node as unknown as Record<string, unknown>).origin_grid_pct as number[] | undefined;
      const target = (node as unknown as Record<string, unknown>).target_grid_pct as number[] | undefined;
      expect(origin).toHaveLength(9);
      expect(target).toHaveLength(9);
      expect(Math.abs(origin!.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(1);
      expect(Math.abs(target!.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(1);
    }
  });

  it("los campos de arquetipo del dataset son coherentes para todos los nodos", () => {
    const archetypes = data.meta.archetypes ?? [];
    expect(archetypes).toHaveLength(18);
    expect(data.meta.roles).toHaveLength(5);
    const expectedPerRole: Record<string, number> = {
      "Center Back": 3,
      "Full Back": 4,
      "Defensive/Central Midfielder": 4,
      "Attacking Midfielder / Winger": 3,
      Forward: 4,
    };
    for (const role of data.meta.roles) {
      expect(archetypes.filter((archetype) => archetype.role === role)).toHaveLength(
        expectedPerRole[role],
      );
    }
    for (const label of [
      "Lateral centrador",
      "Interior creativo con llegada",
      "Delantero fuerte en aire",
    ]) {
      expect(archetypes.some((archetype) => archetype.label === label)).toBe(true);
    }
    const byId = new Map(archetypes.map((archetype) => [archetype.id, archetype]));
    expect(byId.size).toBe(archetypes.length);

    for (const node of data.nodes) {
      expect(typeof node.archetype_id).toBe("number");
      const def = byId.get(node.archetype_id!);
      expect(def, `arquetipo inexistente para ${node.name}`).toBeDefined();
      expect(def!.role).toBe(node.role);
      expect(node.archetype_label).toBe(def!.label);
      expect(node.archetype_role).toBe(node.role);
      expect(node.archetype_confidence).toBeGreaterThanOrEqual(0);
      expect(node.archetype_confidence).toBeLessThanOrEqual(1);
      expect(node.archetype_fit).toBeCloseTo(node.archetype_confidence ?? 0, 5);
      expect(Array.isArray(node.archetype_mix)).toBe(true);
      expect(node.archetype_mix!.length).toBeGreaterThan(0);
      expect(node.archetype_mix!.length).toBeLessThanOrEqual(2);
      // La mezcla guarda como máximo los 2 componentes con p >= 0.10 (puede ser parcial).
      const totalProb = node.archetype_mix!.reduce((sum, item) => sum + item.prob, 0);
      expect(totalProb).toBeLessThanOrEqual(1 + 0.005);
      expect(totalProb).toBeGreaterThanOrEqual(node.archetype_mix![0].prob - 0.001);
      expect(node.archetype_mix![0].id).toBe(node.archetype_id);
      expect(node.archetype_mix![0].label).toBe(node.archetype_label);
      expect(node.archetype_mix![0].prob).toBeCloseTo(node.archetype_confidence ?? 0, 3);
      for (let i = 0; i < node.archetype_mix!.length; i += 1) {
        const item = node.archetype_mix![i];
        expect(item.prob).toBeGreaterThanOrEqual(0.1);
        expect(item.prob).toBeLessThanOrEqual(1);
        if (i > 0) expect(item.prob).toBeLessThanOrEqual(node.archetype_mix![i - 1].prob);
        const mixDef = byId.get(item.id);
        expect(mixDef).toBeDefined();
        expect(mixDef!.role).toBe(node.role);
        expect(item.label).toBe(mixDef!.label);
      }
    }
  });
});
