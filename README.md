# ScoutingGems

**Trabajo Final de Máster (TFM)**, plataforma de scouting futbolístico basada en grafos:
detección de perfiles funcionales equivalentes, sub-roles tácticos y contexto competitivo
a partir de datos públicos de eventos. La aplicación es estática (Astro + TypeScript + Canvas 2D/SVG), sin backend. El pipeline de
datos vive en el repositorio y regenera el JSON que consume la web.

## Tech stack

### Frontend

| Tecnología | Uso |
| --- | --- |
| **Astro 6.4.8** | Páginas estáticas, componentes `.astro` y build a `dist/` |
| **TypeScript 5.9.3** | Contrato de datos tipado en `src/types/scouting.ts`, store y renderer |
| **Tailwind CSS 4.3.5** (`@tailwindcss/vite`) | Estilos utilitarios y tema claro/oscuro vía variables CSS |
| **Cytoscape.js 3.35.0** | Explorador clásico de grafos (`/scouting`) |
| **Canvas 2D + SVG nativos** | Mapa táctico interactivo, radar y campos 4×3 de la Fase 4 (sin librerías de gráficos) |
| **@astrojs/check 0.9.12** | Comprobación de tipos (`npm run check`) |

### Pipeline de datos y modelos

| Tecnología | Uso |
| --- | --- |
| **Python 3.11** | Lenguaje del pipeline (`pipeline/`) y scripts de ingesta (`src/data/`) |
| **statsbombpy** | Descarga de eventos y partidos de StatsBomb Open Data |
| **pandas + pyarrow** | Lectura de los `.parquet` 2025/26 y manipulación tabular (`pyarrow` es el motor Parquet de `pandas.read_parquet`) |
| **NumPy** | Álgebra de features y matrices de similitud |
| **scikit-learn** | KMeans, GaussianMixture (GMM K=15), Silhouette, Davies-Bouldin y NMI |
| **umap-learn** | Reducción de dimensionalidad a 2D de las proyecciones |
| **NetworkX** | Grafo k-NN base y layout inicial |
| **PyTorch + PyTorch Geometric** | GraphSAGE (`SAGEConv`) y LightGCN entrenados con link prediction / BPR |
| **requests-cache** | Caché transparente de las llamadas de `statsbombpy` |

### Despliegue

**GitHub Actions + GitHub Pages**: `.github/workflows/deploy.yml` compila y publica el sitio en
`https://madvillainism.github.io/ScoutingGems/`.

## Fuentes de datos y créditos

- **StatsBomb**: [Open Data](https://github.com/statsbomb/open-data). Eventos de la Premier
  League 2015/16 usados para las métricas por 90' y las firmas espaciales 4×3. StatsBomb no ha
  revisado ni respalda este trabajo.
- **FBRef**: [fbref.com](https://fbref.com/). Estadísticas `standard` y `shooting` de la EFL
  Championship 2015/16 para la ingesta de jugadores de Tier 2.
- **Fjelstul English Football Database**: [jfjelstul/englishfootball](https://github.com/jfjelstul/englishfootball).
  Clasificaciones históricas (posición, PPG, GD/90) para el `team_strength_index`.
- **Parquet 2025/26**: ficheros `pv_*` de `src/data/parquets_2526/` (Premier League y
  Championship de Inglaterra, Primera y Segunda de España) usados en la ingesta más reciente.

> Aviso académico: este proyecto es un TFM. Las marcas y los datos pertenecen a sus propietarios;
> el uso se limita a investigación y docencia.

## Conjunto de datos

- `src/data/scouting_graph_data.json`: **1.752 jugadores** de la temporada 2025/26
  (`ENG-PL`, `ENG-C`, `SPA-PD`, `SPA-SD`), con `league_id`, `spatial_imputed`,
  `team_strength_index`, `context_adjusted_score`, GMM (`gmm_cluster_id`, `archetype_mix`,
  `is_hybrid_profile`) y 4 modelos (`cosine_baseline`, `umap_clustering`, `graphsage`,
  `lightgcn`) con `positions` y `links` sobre los 1.752 nodos.
- `src/data/scouting_graph_data_old.json`: dataset histórico 2015/16 de 916 jugadores
  (404 Premier League + 512 Championship), base de las fases 1–4.
- 10 métricas `/90`, 24 zonas espaciales 4×3, 5 macro-roles, glosario de métricas y contexto
  de clubes en `meta`.

## Fases del proyecto

1. **Fase 1**: ingesta, ingeniería de características, grafo k-NN y exportación JSON.
2. **Fase 2**: UMAP + KMeans intra-rol para descubrir sub-roles tácticos.
3. **Fase 3**: GraphSAGE auto-supervisado y LightGCN bipartito; `purity@5`,
   `role_purity_at_5`, `cross_role_neighbor_rate` y `cross_league_neighbor_rate`.
4. **Fase 4**: contexto competitivo, store reactivo, motor Canvas 2D, inspector táctico y
   GMM (K=15) de arquetipos latentes.
5. **Ingesta 2025/26**: conversión de parquet a JSON (`build_parquets_2526.py`).

## Modelos y métricas

Los cuatro modelos comparten el mismo espacio de entrada. Cada métrica `/90` se normaliza
dentro de su macro-rol (`meta.role_axes`) y cada jugador incorpora 24 zonas espaciales en una
rejilla 4×3. Las estadísticas y los patrones espaciales pesan 0,55 y 0,45. Una métrica ajena
al rol del jugador toma el valor neutro 0,5. LightGCN aplica enmascaramiento estricto de esas
dimensiones en el grafo.

| Modelo | Qué compara | Grafo | Métrica principal |
| --- | --- | --- | --- |
| `cosine_baseline` | Similitud coseno directa entre vectores de características. | k-NN jugador a jugador. | `purity@5`. |
| `umap_clustering` | Proximidad en la proyección UMAP y partición KMeans. | Vecinos Top-K en el espacio reducido. | `purity@5` de la partición. |
| `graphsage` | Similitud entre embeddings de 32 dimensiones aprendidos con dos capas SAGEConv y link prediction auto-supervisado desde el k-NN base. | k-NN jugador a jugador sobre embeddings. | `purity@5`. |
| `lightgcn` | Embeddings derivados de la co-ocurrencia ponderada jugador y característica. | Bipartito jugador↔(10 métricas y 24 zonas), tres capas de propagación simétrica y BPR. | `purity@5`. |

| Métrica | Qué mide |
| --- | --- |
| `purity@5` | Coherencia de los cinco vecinos con `cluster_id`. |
| `role_purity@5` | Coherencia de los cinco vecinos con el macro-rol. |
| `cross_role_neighbor_rate` | Fracción de vecinos de otro macro-rol. |
| `cross_league_neighbor_rate` | Fracción de vecinos de otra competición. |

Las tres primeras métricas se calculan en `pipeline/gnn_models.py`.
`cross_league_neighbor_rate` se añade en `src/data/retrain_models_pl_ch.py` y
`build_parquets_2526.py`. `purity@5` mide consistencia interna con `cluster_id`, el resultado
de KMeans sobre UMAP, y no mide calidad externa.

## Comandos

| Comando | Acción |
| --- | --- |
| `npm install` | Instala dependencias frontend |
| `npm run dev` | Servidor local en `http://localhost:4321/ScoutingGems/` |
| `npm run build` | Compila a `dist/` |
| `npm run preview` | Previsualiza el build |
| `npm run check` | `astro check` (TypeScript) |

Regeneración del dataset histórico:

```bash
python -m venv pipeline/.venv
pipeline/.venv/Scripts/python.exe -m pip install -r pipeline/requirements.txt
$env:PYTHONPATH = "pipeline"
pipeline/.venv/Scripts/python.exe pipeline/scouting_pipeline.py
python src/data/enrich_scouting_context.py
python src/data/enrich_gmm_archetypes.py
```

Ingesta 2025/26 y diagnóstico de parquet:

```bash
python src/data/build_parquets_2526.py
python src/data/check_parquets.py
python src/data/inspect_parquet_2526.py
```

## Páginas

- `/`: aplicación principal (Fase 4), HUD de modelos, mapa Canvas 2D e inspector táctico.
- `/fase4/`: acceso alternativo a la misma aplicación.
- `/scouting/`: explorador clásico con Cytoscape.js, tabla paginada, comparador y plantilla.

## Estructura

```
pipeline/            ingesta, features, GNN y exportación
src/data/            JSON generado, glosario TS, parquet 2025/26 y scripts de enriquecimiento
src/types/           contrato tipado del dataset
src/lib/             store EventTarget, helpers y renderer Canvas
src/components/      vistas Astro
src/pages/           páginas estáticas
.github/workflows/   despliegue a GitHub Pages
```
