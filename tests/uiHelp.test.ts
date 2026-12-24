import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("Sección AYUDA y capas aditivas en la interfaz", () => {
  it("la ayuda desplegable explica Clutch Factor, Big Stage Index, importancia y límites", () => {
    const help = read("src/components/HelpSection.astro");
    expect(help).toContain('id="ayuda"');
    expect(help).toContain("<details");
    expect(help).toContain("AYUDA");
    expect(help).toContain("Clutch Factor (CF)");
    expect(help).toContain("Big Stage Index (BSI)");
    expect(help).toContain("importancia = elo_liga");
    expect(help).toContain("BSI = 100");
    expect(help).toContain("min_grandes");
    expect(help).toContain("Límite importante");
    expect(help).toContain("adjusted_links");
    expect(help).toContain("acciones fuertes");
    expect(help).toContain("×0,65");
    expect(help).toContain("meta.enrichment");
  });

  it("la ayuda está incluida en las tres páginas y el constructor usa la lógica testeada", () => {
    for (const page of ["index.astro", "fase4.astro", "scouting.astro"]) {
      const source = read(`src/pages/${page}`);
      expect(source).toContain("HelpSection");
      expect(source).toContain("<HelpSection");
    }
    const builder = read("src/components/ArchetypeBuilder.astro");
    expect(builder).toContain('from "../lib/archetypeBuilder"');
    expect(builder).toContain("BUILDER_METRICS");
    expect(builder).toContain("rankArchetypeMatches");
    expect(builder).toContain("CUSTOM_ARCHETYPES_STORAGE_KEY");
    expect(builder).toContain('id="builder-name"');
    expect(builder).toContain('id="builder-save"');
    expect(builder).toContain("data-builder-player");
    expect(read("src/components/ModelSwitcherHUD.astro")).toContain("ArchetypeBuilder");
  });

  it("el HUD, el glosario y el visor reflejan el grafo reprocesado", () => {
    expect(read("src/components/ModelSwitcherHUD.astro")).toContain("grafo reprocesado");
    expect(read("src/components/ModelLegendTab.astro")).toContain("adjusted_links");
    const inspector = read("src/components/PlayerInspector.astro");
    expect(inspector).toContain("Defensive Third");
    expect(inspector).toContain("origin_grid_pct");
    expect(inspector).toContain("target_grid_pct");
    const renderer = read("src/lib/graphRenderer.ts");
    expect(renderer).toContain("adjusted_links");
    expect(renderer).toContain("activeLinks()");
  });
});
