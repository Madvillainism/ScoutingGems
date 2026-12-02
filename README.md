# ScoutingGems

Prueba de concepto para el **Trabajo Final de Master**: modelos de scouting para un club de la Premier League.

## Stack

- Astro 6 (salida estática).
- Cytoscape.js para el grafo de scouting.
- TypeScript.

## Comandos

| Comando | Acción |
| --- | --- |
| `npm install` | Instala dependencias |
| `npm run dev` | Servidor local en `http://localhost:4321/` |
| `npm run build` | Compila a `dist/` |
| `npm run preview` | Previsualiza el build |
| `npm run check` | Comprueba tipos |

## Pipeline de datos

`pipeline/` contiene el flujo completo (StatsBomb → features → grafo k-NN → JSON)
y escribe directamente `src/data/scouting_graph_data.json`. Ver `pipeline/README.md`.

## Componentes

- `src/components/ScoutingGraph.astro`: grafo Cytoscape.js con 4 vistas (coseno / UMAP / GraphSAGE / LightGCN), coloreado por rol o sub-rol, radar por macro-rol y filtros.
- `src/components/PlayerTable.astro`: tabla ordenable/filtrable paginada a 20 jugadores.
- Los radares usan ejes específicos por macro-rol (definidos en `meta.role_axes`).
- `src/components/PlayerCompare.astro`: comparador libre entre jugadores.
- `src/components/SquadInput.astro`: plantilla controlada persistida en `localStorage`.
