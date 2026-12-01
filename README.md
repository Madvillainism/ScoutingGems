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

## Componentes

- `src/components/ScoutingGraph.astro`: grafo de scouting con Cytoscape.js. Acepta `title`, `elements` y `height`.
