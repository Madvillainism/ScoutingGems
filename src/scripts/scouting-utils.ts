export interface Player {
  id: number;
  name: string;
  team: string;
  position: string;
  role?: string;
  minutes: number;
  pass_acc: number;
  passes_p90: number;
  prog_passes_p90: number;
  crosses_p90: number;
  key_passes_p90: number;
  carries_p90: number;
  def_actions_p90: number;
  shots_p90: number;
  clearances_p90: number;
  interceptions_p90: number;
  x?: number;
  y?: number;
  mirrored?: boolean;
}

export interface Link {
  source: number | string;
  target: number | string;
  weight: number;
}

export interface Bounds {
  [key: string]: { min: number; max: number };
}

export interface GraphData {
  meta?: {
    roles?: string[];
    role_colors?: Record<string, string>;
    axes?: { key: string; label: string }[];
    role_axes?: Record<string, { key: string; label: string }[]>;
    [key: string]: unknown;
  };
  bounds?: { by_role?: Record<string, Bounds>; global?: Bounds };
  models?: Record<string, unknown>;
  nodes: Player[];
  links: Link[];
}

export const AXES = [
  { key: "pass_acc", label: "Prec. Pase %" },
  { key: "passes_p90", label: "Pases/90" },
  { key: "prog_passes_p90", label: "Pases Prog/90" },
  { key: "crosses_p90", label: "Centros/90" },
  { key: "key_passes_p90", label: "Pases Clave/90" },
  { key: "carries_p90", label: "Conducciones/90" },
  { key: "def_actions_p90", label: "Acc. Def/90" },
  { key: "shots_p90", label: "Tiros/90" },
  { key: "clearances_p90", label: "Despejes/90" },
  { key: "interceptions_p90", label: "Intercepciones/90" },
] as const;

/** Ejes valorables por macro-rol (se usan si el JSON no trae `meta.role_axes`). */
export const DEFAULT_ROLE_AXES: Record<string, string[]> = {
  "Center Back": [
    "pass_acc", "passes_p90", "prog_passes_p90", "clearances_p90",
    "interceptions_p90", "def_actions_p90", "carries_p90",
  ],
  "Full Back": [
    "pass_acc", "passes_p90", "prog_passes_p90", "crosses_p90",
    "key_passes_p90", "def_actions_p90", "carries_p90",
  ],
  "Defensive/Central Midfielder": [
    "pass_acc", "passes_p90", "prog_passes_p90", "key_passes_p90",
    "interceptions_p90", "def_actions_p90", "carries_p90",
  ],
  "Attacking Midfielder / Winger": [
    "pass_acc", "passes_p90", "prog_passes_p90", "crosses_p90",
    "key_passes_p90", "carries_p90", "shots_p90",
  ],
  Forward: [
    "pass_acc", "passes_p90", "prog_passes_p90", "key_passes_p90",
    "carries_p90", "shots_p90",
  ],
};

/** Ejes del radar para un macro-rol, con degradacion a los 10 ejes globales. */
export function axesForRole(
  data: GraphData,
  role?: string,
): { key: string; label: string }[] {
  const configured = role ? data.meta?.role_axes?.[role] : undefined;
  if (configured?.length) return configured;
  const labels = new Map<string, string>(AXES.map((a) => [a.key, a.label]));
  const keys = role ? DEFAULT_ROLE_AXES[role] : undefined;
  if (keys?.length) return keys.map((key) => ({ key, label: labels.get(key) ?? key }));
  return (data.meta?.axes ?? AXES).map((a: { key: string; label: string }) => ({
    key: a.key,
    label: a.label,
  }));
}

/** Rangos de los ejes calculados sobre un conjunto de jugadores. */
export function computeBounds(nodes: Player[]): Bounds {
  const b: Bounds = {};
  for (const a of AXES) {
    const vals = nodes.map((n) => Number(n[a.key as keyof Player] ?? 0));
    b[a.key] = { min: Math.min(...vals), max: Math.max(...vals) };
  }
  return b;
}

/**
 * Bounds del macro-rol del jugador seleccionado, con degradacion elegante:
 * JSON -> by_role[role] -> by_role calculado de los nodos del rol -> global.
 */
export function boundsForRole(data: GraphData, role?: string): Bounds {
  const roleBounds = data.bounds?.by_role;
  if (role && roleBounds?.[role]) return roleBounds[role];
  if (role) {
    const sameRole = data.nodes.filter((n) => n.role === role);
    if (sameRole.length) return computeBounds(sameRole);
  }
  if (data.bounds?.global) return data.bounds.global;
  return computeBounds(data.nodes);
}

export function normalize(val: number, key: string, bounds: Bounds): number {
  const min = bounds[key]?.min ?? 0;
  const max = bounds[key]?.max ?? 1;
  if (max === min) return 0.5;
  const value = Number.isFinite(val) ? val : min;
  return Math.max(0.08, Math.min(1, (value - min) / (max - min)));
}

export function cosineSimilarity(a: Player, b: Player, bounds: Bounds): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const ax of AXES) {
    const va = normalize(Number(a[ax.key as keyof Player] ?? 0), ax.key, bounds);
    const vb = normalize(Number(b[ax.key as keyof Player] ?? 0), ax.key, bounds);
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function topNeighbors(
  player: Player,
  nodes: Player[],
  bounds: Bounds,
  n = 5,
  role?: string,
) {
  const pool = role ? nodes.filter((nd) => nd.role === role) : nodes;
  return pool
    .map((nd) => ({ node: nd, sim: cosineSimilarity(player, nd, bounds) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, n);
}

export function edgeWeight(source: number, target: number, links: Link[]): number | null {
  const l = links.find(
    (e) => Number(e.source) === source && Number(e.target) === target,
  );
  if (l) return l.weight;
  const l2 = links.find(
    (e) => Number(e.target) === source && Number(e.source) === target,
  );
  return l2 ? l2.weight : null;
}

export function roleColor(data: GraphData, role?: string): string {
  return (role && data.meta?.role_colors?.[role]) || "#64748b";
}

export function rolesIn(data: GraphData): string[] {
  return data.meta?.roles ?? [...new Set(data.nodes.map((n) => n.role ?? ""))].filter(Boolean);
}
