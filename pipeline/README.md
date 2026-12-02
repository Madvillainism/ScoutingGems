# Pipeline de datos (Fase 1)

Flujo 100 % local y reproducible: **ingesta → features → grafo k-NN → JSON → Astro**.

## Ejecutar

```bash
python -m venv pipeline/.venv
pipeline/.venv/Scripts/python.exe -m pip install -r pipeline/requirements.txt
$env:PYTHONPATH = "pipeline"          # PowerShell
pipeline/.venv/Scripts/python.exe pipeline/scouting_pipeline.py
```

También se puede abrir `pipeline/build_graph.ipynb`: cada celda ejecuta una etapa
del mismo módulo (`scouting_pipeline.py`).

## Configuración

Las variables están al inicio de `scouting_pipeline.py` (y se pueden sobreescribir
en la celda 1 del notebook):

| Variable | Valor | Significado |
| --- | --- | --- |
| `COMPETITION_ID` / `SEASON_ID` | `2` / `27` | Premier League 2015/16 |
| `MAX_MATCHES` | `None` | `None` = temporada completa; entero = muestreo |
| `MIN_MINUTES` | `450` | Filtro mínimo de minutos |
| `K_NEIGHBORS` / `SIM_THRESHOLD` | `4` / `0.45` | Grafo k-NN |
| `W_STATS` / `W_PATTERNS` | `0.55` / `0.45` | Peso de stats vs. firmas espaciales |

## Macro-roles

`Center Back`, `Full Back`, `Defensive/Central Midfielder`,
`Attacking Midfielder / Winger`, `Forward`. Porteros excluidos.
Los laterales y extremos/mediapuntas izquierdos se reflejan en el eje Y (0-80)
para poder comparar bandas contrarias.

## Salida

`src/data/scouting_graph_data.json` con claves `meta`, `bounds` (por macro-rol),
`models` (`cosine_baseline`, más modelos futuros marcados como `planned`), `nodes`
y `links`. Cada nodo incluye 10 métricas por 90 min (incluidas `clearances_p90`
e `interceptions_p90`) y las firmas espaciales `origin_z0..11` / `target_z0..11`
(rejilla 4×3).

### Fase 2: aprendizaje no supervisado

Sobre las mismas features estandarizadas intra-rol se calcula:
- **UMAP 2D** (`n_neighbors=10`, `min_dist=0.15`, `metric='cosine'`, `random_state=42`),
  guardado en `models.umap_clustering.positions`.
- **KMeans intra-rol** (3 sub-roles por macro-rol, 15 en total) con etiquetas
  automáticas a partir de los centroides (p. ej. `Full Back · Alta Conducciones / Alta Pases clave`).
- **Métricas**: Silhouette, Calinski-Harabasz y Purity@5 de clúster, más el
  Purity@5 de rol del baseline coseno.

### Fase 3: GNN (GraphSAGE + LightGCN)

`gnn_models.py` construye el vector conjunto de cada jugador con las métricas de
su macro-rol (normalizadas con `bounds.by_role`, relleno neutro 0.5 en las
ajenas) más las 24 zonas espaciales compartidas, ponderadas 0.55 / 0.45.

- **GraphSAGE**: k-NN base k=10 sobre el vector combinado, SAGEConv 2 capas
  (64 → 32), ReLU + Dropout 0.2, link prediction auto-supervisado con negative
  sampling. Sin usar `cluster_id` como etiqueta.
- **LightGCN**: grafo bipartito 404 jugadores ↔ 10 nodos de métricas (solo las
  de `role_axes`, enmascaramiento estricto) + 24 nodos espaciales globales;
  propagación simétrica de 3 capas y BPR loss.
- Ambos embeddings se evalúan con `purity_at_5`, `role_purity_at_5` y
  `cross_role_neighbor_rate`, junto a `cosine_baseline` y `umap_clustering`.

Los 4 modelos comparten la misma estructura en el JSON: `status`, `k`, `metrics`,
`positions` (`{"id": [x, y]}`) y `links`. `meta.metric_glossary` documenta cada
métrica para la leyenda del frontend.

`meta.role_axes` define qué ejes del radar son valorables en cada macro-rol:
los centrales miden despejes e intercepciones (no centros ni tiros), los
delanteros miden tiros y pases clave (no despejes), etc. El frontend consume
este mapa para dibujar un radar distinto según el jugador seleccionado.
