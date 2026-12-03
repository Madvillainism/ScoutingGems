# ScoutingGems

**Trabajo Final de Máster (TFM)** — Plataforma de scouting futbolístico basada en grafos:
detección de perfiles funcionales equivalentes y sub-roles tácticos a partir de datos
públicos de eventos y contexto competitivo.

La aplicación es 100 % estática (Astro + TypeScript + Canvas 2D/SVG), sin backend.
El pipeline de datos vive dentro del repositorio y regenera el JSON consumido por la web.

## Fuentes de datos y créditos

- **StatsBomb** — [Open Data](https://github.com/statsbomb/open-data). Datos de eventos de
  la Premier League 2015/16 (1.313.773 eventos) usados para las métricas por 90 minutos
  y las firmas espaciales 4×3. StatsBomb no ha revisado ni respalda este trabajo.
- **FBRef** — [fbref.com](https://fbref.com/). Estadísticas de la EFL Championship 2015/16
  (ficheros `standard` y `shooting`) empleadas para la ingesta de 512 jugadores de Tier 2.
- **Fjelstul English Football Database** — [jfjelstul/englishfootball](https://github.com/jfjelstul/englishfootball).
  Clasificaciones históricas (posición, PPG, GD/90) para construir el `team_strength_index`
  y el contexto competitivo de los clubes.
- **PyTorch Geometric**, **UMAP**, **scikit-learn**, **NetworkX** y **Astro** — herramientas
  empleadas en el análisis y la visualización.

> Aviso: este proyecto es una pieza académica de TFM. Las marcas y datos pertenecen a sus
> respectivos propietarios; el uso se limita a fines de investigación y docencia.

## Conjunto de datos

`src/data/scouting_graph_data.json`:

- **916 jugadores**: 404 de Premier League (`ENG-PL`) + 512 de EFL Championship (`ENG-CH`), temporada 2015/16, mínimo 450 minutos.
- 10 métricas `/90` con rangos por macro-rol, 24 probabilidades espaciales (`origin_z0..11`, `target_z0..11`) y simetría especular en roles de banda.
- `meta.team_context`: rank, PPG, GD/90, TSI y estatus de 56 clubes; `meta.metric_glossary`: definiciones tácticas.
- 5 macro-roles y 15 sub-roles descubiertos por clustering; 4 modelos con la misma estructura (`metrics`, `positions`, `links`).
- Los jugadores de Championship no disponen de tracking XY histórico: sus 24 zonas son un **prior transferido** desde los arquetipos de rol más cercanos de Premier League (`spatial_imputed: true`, señalado en la interfaz).

## Fases del proyecto

1. **Fase 1** — ingesta, ingeniería de características, grafo k-NN y exportación JSON.
2. **Fase 2** — UMAP + KMeans intra-rol para descubrir sub-roles tácticos.
3. **Fase 3** — GraphSAGE auto-supervisado y LightGCN bipartito; `purity@5`, `role_purity@5` y `cross_role_neighbor_rate`.
4. **Fase 4** — contexto competitivo Fjelstul, ingesta de Championship, `cross_league_neighbor_rate`, store reactivo, motor Canvas 2D e inspector táctico. Se añadió un **GMM (K=15)** sobre el espacio latente (`gmm_cluster_id`, `archetype_mix`, `is_hybrid_profile`) y figuras de ocupación 4×3 generadas con `mplsoccer` en `src/data/figures_tfm/` y servidas desde `public/figures/`.

## Comandos

| Comando | Acción |
| --- | --- |
| `npm install` | Instala dependencias frontend |
| `npm run dev` | Servidor local en `http://localhost:4321/ScoutingGems/` |
| `npm run build` | Compila a `dist/` |
| `npm run preview` | Previsualiza el build |
| `npm run check` | `astro check` (TypeScript) |

Para regenerar el dataset:

```bash
python -m venv pipeline/.venv
pipeline/.venv/Scripts/python.exe -m pip install -r pipeline/requirements.txt
$env:PYTHONPATH = "pipeline"
pipeline/.venv/Scripts/python.exe pipeline/scouting_pipeline.py
python src/data/enrich_scouting_context.py   # contexto Fjelstul
```

Los scripts de ingesta de Championship están en `src/data/`.

## Páginas

- `/` y `/scouting`: explorador clásico (Cytoscape.js), tabla paginada, comparador y plantilla controlada.
- `/fase4`: HUD de modelos, mapa Canvas 2D con transiciones animadas, inspector táctico (radar por rol, mapas 4×3, Top-5 híbrido/inter-liga) y glosario de métricas.

## Estructura

```
pipeline/            ingesta, features, GNN y exportación
src/data/            JSON generado, glosario TS y scripts de Championship
src/types/           contrato tipado del dataset
src/lib/             store EventTarget, helpers y renderer Canvas
src/components/      vistas Astro
src/pages/           páginas estáticas
.github/workflows/   despliegue a GitHub Pages
```
