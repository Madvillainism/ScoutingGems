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
| **Vitest 5.1.2** | Tests unitarios y de integridad del dataset (`npm test`) |

### Pipeline de datos y modelos

| Tecnología | Uso |
| --- | --- |
| **Python 3.11** | Lenguaje del pipeline (`pipeline/`) y scripts de ingesta (`src/data/`) |
| **statsbombpy** | Descarga de eventos y partidos de StatsBomb Open Data |
| **pandas** | Manipulación tabular de los datos de entrada |
| **NumPy** | Álgebra de features y matrices de similitud |
| **scikit-learn** | KMeans, GaussianMixture (3–4 componentes por macro-rol = 18 arquetipos), Silhouette, Davies-Bouldin y NMI |
| **umap-learn** | Reducción de dimensionalidad a 2D de las proyecciones |
| **NetworkX** | Grafo k-NN base y layout inicial |
| **PyTorch + PyTorch Geometric** | GraphSAGE (`SAGEConv`) y LightGCN entrenados con link prediction / BPR |
| **requests-cache** | Caché transparente de las llamadas de `statsbombpy` |

### Despliegue

**GitHub Actions + GitHub Pages**: `.github/workflows/deploy.yml` compila y publica el sitio en
`https://madvillainism.github.io/ScoutingGems/`.

## Fuentes de datos y créditos

- **Eventing Stats Perform 2025/26**: eventos de `ENG-PL`, `ENG-C`, `SPA-PD` y `SPA-SD` para
  las 10 métricas del modelo, las 29 estadísticas ampliadas y los estilos tácticos por equipo
  (86 equipos). La Ligue 1 y las competiciones continentales quedan fuera de la muestra.
- **Wikidata**: [wikidata.org](https://www.wikidata.org/). Fechas de nacimiento de futbolistas
  obtenidas por etiqueta exacta y club; la edad se calcula en el cliente a partir de la fecha
  completa (`date_of_birth`) para que sea dinámica.
- **Transfermarkt (snapshot abierto)**: [dcaribou/transfermarkt-datasets](https://github.com/dcaribou/transfermarkt-datasets)
  (CC0-1.0, actualizado a 6 de julio de 2026). Fechas de nacimiento contrastadas y valor de
  mercado opcional de referencia, siempre con fecha y fuente; no se usa para entrenar modelos.
  El reprocesamiento cruza nombre normalizado, club y fecha de nacimiento, y acepta nombres con
  los mismos tokens en otro orden (p. ej. `Paik Seung-Ho` / `Seung-ho Paik`) cuando el club o la
  temporada reciente lo confirman. El valor de mercado se recupera también por nombre exacto +
  fecha de nacimiento aunque el jugador haya cambiado de club.
- **StatsBomb**: [Open Data](https://github.com/statsbomb/open-data). Eventos históricos de la
  Premier League 2015/16 usados en las fases iniciales (métricas por 90' y firmas espaciales 4×3).
  StatsBomb no ha revisado ni respalda este trabajo.
- **FBRef**: [fbref.com](https://fbref.com/). Estadísticas `standard` y `shooting` de la EFL
  Championship 2015/16 para la ingesta histórica de jugadores de Tier 2.
- **Fjelstul English Football Database**: [jfjelstul/englishfootball](https://github.com/jfjelstul/englishfootball).
  Clasificaciones históricas (posición, PPG, GD/90) para el `team_strength_index`.
> Aviso académico: este proyecto es un TFM. Las marcas y los datos pertenecen a sus propietarios;
> el uso se limita a investigación y docencia.

## Conjunto de datos

- `src/data/scouting_graph_data.json`: **1.752 jugadores** de la temporada 2025/26
  (`ENG-PL`, `ENG-C`, `SPA-PD`, `SPA-SD`), con `league_id`, `spatial_imputed`,
  `team_strength_index`, `context_adjusted_score` (0–1), `context_adjusted_index` (0–100),
  `context_adjusted_components`, `clutch_factor`, `big_stage_index` y `clutch_components`,
  4 modelos (`cosine_baseline`, `umap_clustering`, `graphsage`, `lightgcn`) con `positions`
  y `links` sobre los 1.752 nodos.
- Capas aditivas del dataset 2025/26:
  - **Edad dinámica**: `date_of_birth` (AAAA-MM-DD), `age_source` y `age_confidence`;
    1.572 de 1.752 nodos con fecha válida (Wikidata, snapshot de Transfermarkt y coincidencia
    por orden de tokens confirmada por club o temporada reciente).
  - **Arquetipos puros por rol**: GMM de 3 o 4 componentes según macro-rol (18 en total) con
    nombres descriptivos en `archetype_id`, `archetype_label`, `archetype_mix` y
    `archetype_confidence` (incluye *Lateral centrador*, *Interior creativo con llegada* y
    *Delantero fuerte en aire*).
    Se conservan `cluster_id` / `cluster_label` originales para que `purity@5` siga siendo
    trazable frente a la segmentación de referencia.
  - **Constructor de arquetipo personalizado**: desplegable en el inspector con **14 métricas /90**
    (10 bases + remates, xG, conducciones progresivas y pases al último tercio), sliders 0–100,
    búsqueda por macro-rol o global, nombre libre y guardado local en `localStorage`
    (`scouting-custom-archetypes`). Incluye el ejemplo «Cazador de área»; la afinidad es
    `1 − RMSE` entre el vector normalizado del jugador y el objetivo. No modifica los modelos del
    grafo; la lógica vive en `src/lib/archetypeBuilder.ts` y está cubierta por tests en `tests/`.
  - **Mapas de calor 3×3**: `origin_grid_pct` y `target_grid_pct` guardan 9 porcentajes reales
    (3 tercios × 3 bandas verticales) calculados sobre las coordenadas del eventing 2025/26,
    con Cabecera *Defensive Third · Middle Third · Final Third* y porcentaje exacto por celda.
  - **Estadísticas ampliadas**: 29 métricas de eventing 2025/26 en `display_stats` (goles,
    asistencias, xG, npxG, xA, pases, progresión, centros, regates, defensa, etc.),
    paginadas en el inspector y ausentes de los 4 modelos de similitud.
  - **Estilos tácticos por equipo**: 6 dimensiones (posesión, progresión, verticalidad, presión
    alta, amplitud y ritmo) en `meta.team_styles` para 86 equipos; panel de equipos populares
    con Real Madrid, Barcelona, Liverpool y Aston Villa, todos con estilo disponible.
  - **Progresión a 3 años**: `progression_basis` (ajuste de métricas del rol, arquetipo, estilo
    y fiabilidad por minutos) y `meta.progression_method`; la curva se calcula en el cliente
    desde la edad y es una proyección transparente basada en supuestos, no una serie observada.
  - **Valor de mercado opcional**: 1.053 referencias recientes de Transfermarkt con fecha y
    fuente (última valoración ≥ 2025-07-01, emparejada por nombre exacto + fecha de nacimiento);
    marcadas con `used_in_models: false`.
  - **Context Adjusted Index (CAI)**: índice 0–100 que multiplica el rendimiento normalizado
    del macro-rol por factores de edad (fecha de nacimiento), valor de mercado (logarítmico,
    neutro si falta), nivel de liga (`elo_weight`) y fuerza del equipo (TSI). Los componentes
    quedan en `context_adjusted_components` y la metodología en `meta.context_method`.
  - **Clutch Factor y Big Stage Index**: a partir del eventing 2025/26 se pondera cada partido
    por liga, jornada, clasificación y TSI del rival; `big_stage_index` (0–100) mide la
    exposición ponderada a partidos importantes y `clutch_factor` (≈0,75–1,25, neutro 1,00)
    compara el rendimiento en esos partidos con la base del jugador (con contracción por
    minutos). Fórmulas y límites en `meta.clutch_method`.
  - **Grafo reprocesado y capa de ajuste explícita**: cada uno de los cuatro modelos incorpora
    `adjusted_links`, con los mismos pares que `links` pero pesos reordenados por
    `similitud_base × contexto (CAI) × Clutch × Big Stage`. El Top-5 cambia respecto al grafo
    base en un 85,6 %–94,9 % de los jugadores según el modelo. La proyección incorpora los
    mismos factores; `links`, `positions` y las métricas base permanecen intactos. Ver
    `meta.model_adjustment` y `meta.graph_reprocessing`.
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
   GMM de arquetipos latentes.
5. **Fase 5**: edades dinámicas, arquetipos puros por rol con nombres descriptivos,
   estadísticas ampliadas paginadas, estilos tácticos por equipo, curva de progresión a 3 años
   y renombrado de los modelos como espacios de similitud coseno.
6. **Fase 6**: contexto competitivo relativo (Context Adjusted Index), Clutch Factor y Big
   Stage Index ponderados por importancia del partido y fuerza del rival, integrados de forma
   explícita y trazable en recomendaciones, comparador, tabla y proyección.
7. **Fase 7**: sección desplegable de **AYUDA** que explica Clutch Factor y Big Stage Index
   (fórmulas, ponderación de partidos, uso y límites), tests automáticos del constructor de
   arquetipo personalizado (`npm test`) y reprocesamiento del dataset que integra las edades y
   los valores de mercado recuperados de Wikidata y Transfermarkt.
8. **Fase 8**: sustitución del equipo no disponible por Aston Villa en el panel de estilos tácticos populares,
   reprocesamiento de los cuatro grafos (`adjusted_links`) con edad, valor de mercado, CAI,
   Clutch Factor y Big Stage Index, y ampliación de la batería de tests a todas las capas
   aditivas y al grafo reprocesado.
9. **Fase 9**: penalización por macro-rol distinto (`role_mismatch_penalty`), Clutch ponderado
   por acciones fuertes (xA, npxG, pases clave…), nombres deportivos de los modelos, corrección
   de rol y arquetipo por posición real, creador de arquetipos con 14 métricas y guardado en
   `localStorage`, y mapas de calor 3×3 con porcentajes exactos de origen y destino.

## Modelos y métricas

Los cuatro modelos comparten el mismo espacio de entrada. Cada métrica `/90` se normaliza
dentro de su macro-rol (`meta.role_axes`) y cada jugador incorpora 24 zonas espaciales en una
rejilla 4×3. Las estadísticas y los patrones espaciales pesan 0,55 y 0,45. Una métrica ajena
al rol del jugador toma el valor neutro 0,5. LightGCN aplica enmascaramiento estricto de esas
dimensiones en el grafo.

| Modelo | Nombre visible | Qué compara | Grafo | Métrica principal |
| --- | --- | --- | --- | --- |
| `cosine_baseline` | **Producción directa /90** | Compara la producción por 90' y las 24 zonas de acción del rol (coseno directo sobre 10 métricas). | k-NN jugador a jugador. | `purity@5`. |
| `umap_clustering` | **Firmas tácticas comprimidas** | Agrupa perfiles de rol similares en un mapa táctico de 10 dimensiones (UMAP 10D + KMeans). | Vecinos Top-K en el espacio reducido. | `purity@5` de la partición. |
| `graphsage` | **Estilo por vecindad deportiva** | Compara el comportamiento de un perfil frente a sus vecinos más parecidos en la red (embeddings SAGEConv de 32D con link prediction auto-supervisado). | k-NN jugador a jugador sobre embeddings. | `purity@5`. |
| `lightgcn` | **Afinidad por rasgos compartidos** | Relaciona jugadores por las mismas métricas y zonas que destacan (co-ocurrencia ponderada en grafo bipartito, 3 capas y BPR). | Bipartito jugador↔(10 métricas y 24 zonas). | `purity@5`. |

| Métrica | Qué mide |
| --- | --- |
| `purity@5` | Coherencia de los cinco vecinos con `cluster_id` (segmentación GMM de referencia conservada). |
| `role_purity@5` | Coherencia de los cinco vecinos con el macro-rol. |
| `cross_role_neighbor_rate` | Fracción de vecinos de otro macro-rol. |
| `cross_league_neighbor_rate` | Fracción de vecinos de otra competición. |

Las tres primeras métricas se calculan en `pipeline/gnn_models.py`.
`cross_league_neighbor_rate` se añade en `src/data/retrain_models_pl_ch.py`.
`purity@5` mide consistencia interna con `cluster_id` (GMM mixto de referencia conservado),
no con los arquetipos puros por rol, y no mide calidad externa. Las capas de edad,
estadísticas ampliadas, estilos y progresión son aditivas: no modifican `links`, `positions`
ni las 10 métricas de entrada de los cuatro modelos.

### Notas metodológicas

- **Arquetipos y corrección por posición real**: cada macro-rol se modela con su propio GMM de
  3 o 4 componentes (18 arquetipos) sobre sus 6 métricas normalizadas (55 %) y la rejilla 3×3
  real de origen+destino (45 %). La asignación de nombres usa z-scores intra-rol de estadísticas
  y de zona (`ARCHETYPE_DESCRIPTOR_SCORES` en `src/data/enrich_2526_roadmap.py`), con pesos
  negativos para evitar que un perfil ofensivo reciba etiquetas defensivas. Además, los jugadores
  con posición nominal «Central Midfielder» que juegan arriba (ataque ≥ 0,8, ataque ≥ 1,25 ×
  defensa y ≥ 30 % en el último tercio) se reclasifican a `Attacking Midfielder / Winger`,
  conservando `position`, `role_nominal` y `role_adjustment_reason` (p. ej. Phil Foden y Arda
  Güler dejan de aparecer como «Mediocentro de contención»). `archetype_mix` guarda como máximo
  los 2 componentes con probabilidad ≥ 0,10. Ver `meta.role_assignment`.
- **Constructor de arquetipo personalizado**: 14 ejes 0–100 (50 por defecto), uno por métrica
  /90 relevante, normalizados con los bounds reales del dataset; afinidad `1 − RMSE`; los 5
  perfiles más afines se pueden seleccionar y los arquetipos con nombre propio se guardan,
  aplican y borran en `localStorage` (`scouting-custom-archetypes`). Es una herramienta aditiva:
  no reentrena ni altera `links`, `positions` ni las métricas de los modelos base.
- **Mapas de calor 3×3**: siguen la división `Defensive Third · Middle Third · Final Third`
  con 3 bandas verticales y muestran el porcentaje exacto de origen de acción y de destino de
  pase sobre el total del jugador (suma ≈ 100 %), sin difuminado. El diferencial 1v1 muestra
  puntos de diferencia A−B. Las firmas heredadas 4×3 (`origin_z`/`target_z`) se conservan para
  los modelos base; los nuevos campos son aditivos (`meta.spatial_grid`).
- **Ayuda en la interfaz**: las páginas principal, `/fase4/` y `/scouting/` incluyen un
  desplegable **AYUDA** con la explicación del Clutch Factor y del Big Stage Index, la fórmula
  de importancia de partido, dónde se utilizan y sus limitaciones, además de la cobertura actual
  de edad, valor de mercado y CAI.
- **Estilos de equipo**: percentiles 0–1 entre los 86 equipos de la muestra a partir de
  posesión, progresión, verticalidad, presión alta, amplitud y ritmo.
- **Curva de progresión**: índice 0–100 que combina rendimiento normalizado del rol,
  ajuste al arquetipo y al estilo del equipo, modulado por una curva de madurez por edad y por
  la fiabilidad de minutos, junto con el CAI, el Clutch Factor y el Big Stage Index. Solo existe
  una temporada (2025/26), por lo que es una proyección orientativa con banda de incertidumbre
  creciente y no una predicción validada.
- **Context Adjusted Index (CAI)**: `100 × metric_fit × age_factor × market_value_factor ×
  league_factor × team_factor`, acotado a 0–100. `metric_fit` es la media de las 6 métricas del
  macro-rol normalizadas por sus bounds; el factor de edad se interpola entre 18 y 40 años
  (referencia 06/07/2026); el de valor de mercado usa `1 + 0,05 × clip((log10(valor) − 6,7),
  −1,2, 1,5)` y es neutro si falta; el de liga es `0,60 + 0,40 × elo_weight`; el de equipo es
  `1 + 0,06 × (0,50 − TSI)`. Un jugador de liga o equipo de menor nivel rinde menos por el
  mismo rendimiento bruto, y la comparación directa muestra la brecha por factor.
- **Importancia de partido, Clutch y Big Stage**: cada equipo-partido recibe
  `importancia = elo_liga × (0,55 + 0,45 × jornada/jornada_máx + 0,10 × última_jornada) ×
  (0,60 + 0,65 × TSI_rival + 0,25 × max(TSI_rival − TSI_propio, 0)) × (1 + bonus)`, con bonus
  de +0,12 en choques del top-8 y +0,10 entre equipos de la parte baja; se convierte en
  percentil global 0–1. `big_stage_index` es la media ponderada por minutos de ese percentil
  (0–100). El rendimiento de cada partido es `0,70 × impacto_rol + 0,30 × acciones_fuertes`,
  donde `acciones_fuertes` es la media ponderada de xA, npxG, pases clave, remates a puerta,
  pases progresivos, regates, entradas ganadas e intercepciones por 90' recortadas a 1.0 por su
  cap; el detalle está en `clutch_components.strong_base_perf` / `strong_big_perf`.
  `clutch_factor = 1 + 0,20 × clip(z, −1,5, 1,5) × minutos_grandes/(minutos_grandes +
  300)`, donde `z` es la desviación intra-rol del cociente entre rendimiento en partidos de
  importancia ≥ 0,70 y rendimiento base; sin muestra suficiente queda en 1,00.
- **Reprocesamiento de edad y valor de mercado**: las búsquedas en Wikidata y en el snapshot de
  Transfermarkt se cruzan por nombre normalizado + club, y se recuperan casos de nombres con
  tokens reordenados cuando coinciden club fuerte o una única fila reciente de Transfermarkt.
  El valor de mercado se resuelve para cualquier fila con el mismo nombre normalizado y la
  misma fecha de nacimiento, priorizando coincidencia de club y la valoración más reciente
  (≥ 2025-07-01, para no mostrar valores obsoletos). Resultado: 1.572/1.752 edades y
  1.053/1.752 valores de mercado; los nodos restantes mantienen factores neutros y la ausencia
  no penaliza. Estos datos solo alimentan el CAI, la proyección y la UI, nunca los modelos base.
- **Límite de datos**: el eventing local 2025/26 cubre `ENG-PL`, `ENG-C`, `SPA-PD` y `SPA-SD`;
  no incluye Champions League, Europa League ni eliminatorias continentales. El Big Stage
  Index y el Clutch Factor aproximan la importancia con liga, jornada, clasificación y TSI del
  rival, por lo que no pueden identificar una final continental real.
- **Reprocesamiento de los grafos (`adjusted_links`)**: para cada arista se calcula
  `peso_ajustado = clip(peso_base × (1 − 0,35 × |CAI_dest − CAI_orig|/100) × (1 + 0,06 ×
  clip((CF_dest − 1)/0,25, −1, 1)) × (1 + 0,05 × clip((BSI_dest − 50)/50, −1, 1)) ×
  (1 − 0,35 × [macro_rol_distinto]), 0, 1)`.
  El CAI incorpora edad, valor de mercado, nivel de liga y TSI; el Clutch Factor y el Big Stage
  Index ponderan el escenario del candidato; la penalización `role_mismatch_penalty` reduce a
  ×0,65 las aristas entre macro-roles distintos (etiqueta «OTRO ROL»). El visor usa
  `adjusted_links` para el encuadre del nodo y las recomendaciones Top-5, mostrando siempre
  `links` como similitud base. Los enlaces originales, las posiciones y las métricas de los
  cuatro modelos no cambian; las estadísticas por modelo están en `meta.graph_reprocessing.per_model`.
  Caso de regresión: Jude Bellingham vs Igor Thiago (roles distintos) pasa de 0,939 a 0,612 en
  LightGCN y sale del podio; Lamine Yamal vs Cristian Carracedo (mismo rol) conserva la brecha
  de CAI (+40,3) sin penalización de rol.
- **Ajuste de recomendaciones y proyección**: la proyección usa el mismo CAI y los modificadores
  de Clutch y Big Stage. Los pesos son una elección de diseño heurística y transparente, no
  aprendida; el ajuste evita equiparar perfiles de niveles competitivos muy distintos.

## Comandos

| Comando | Acción |
| --- | --- |
| `npm install` | Instala dependencias frontend |
| `npm run dev` | Servidor local en `http://localhost:4321/ScoutingGems/` |
| `npm run build` | Compila a `dist/` |
| `npm run preview` | Previsualiza el build |
| `npm run check` | `astro check` (TypeScript) |
| `npm test` | `vitest run`: tests del constructor de arquetipo, ayuda, grafo reprocesado, regresiones y integridad de datos (30 tests) |

Regeneración del dataset histórico:

```bash
python -m venv pipeline/.venv
pipeline/.venv/Scripts/python.exe -m pip install -r pipeline/requirements.txt
$env:PYTHONPATH = "pipeline"
pipeline/.venv/Scripts/python.exe pipeline/scouting_pipeline.py
python src/data/enrich_scouting_context.py
python src/data/enrich_gmm_archetypes.py
```

## Páginas

- `/`: aplicación principal (Fase 4), HUD de modelos, mapa Canvas 2D, inspector táctico,
  constructor de arquetipo personalizado y sección desplegable **AYUDA** (Clutch Factor y Big
  Stage Index).
- `/fase4/`: acceso alternativo a la misma aplicación, con la misma sección de ayuda.
- `/scouting/`: explorador clásico con Cytoscape.js, tabla paginada (incluye columnas CAI,
  Clutch y BSI), comparador con brecha de contexto, plantilla y sección de ayuda.

## Estructura

```
pipeline/            ingesta, features, GNN y exportación
src/data/            JSON generado, glosario TS y scripts de enriquecimiento
src/types/           contrato tipado del dataset
src/lib/             store EventTarget, helpers, constructor de arquetipo y renderer Canvas
src/components/      vistas Astro (incluye HelpSection y ArchetypeBuilder)
src/pages/           páginas estáticas
tests/               tests Vitest del constructor de arquetipo y del dataset
.github/workflows/   despliegue a GitHub Pages
```
