/** Contrato de datos de Fase 4: scouting_graph_data.json enriquecido. */

export type ModelKey =
  "cosine_baseline" | "umap_clustering" | "graphsage" | "lightgcn";

export type LeagueId = "ENG-PL" | "ENG-CH" | "ESP-LL2" | string;

export type MetricKey =
  | "pass_acc"
  | "passes_p90"
  | "prog_passes_p90"
  | "crosses_p90"
  | "key_passes_p90"
  | "carries_p90"
  | "def_actions_p90"
  | "shots_p90"
  | "clearances_p90"
  | "interceptions_p90"
  // Claves reales del dataset 2025/26 (valores por 90 salvo xA / npxG).
  | "passes_completed"
  | "progressive_passes"
  | "dribbles_completed"
  | "key_passes"
  | "xa"
  | "np_xg"
  | "shots_on_target"
  | "tackles_won"
  | "interceptions"
  | "clearances";

export interface League {
  name: string;
  tier: number;
  elo_weight: number;
}

export interface TeamContext {
  league_id: LeagueId;
  tier: number;
  rank: number;
  ppg: number;
  gd_per_90: number;
  team_strength_index: number;
  status: string;
}

export interface ArchetypeMixItem {
  id: number;
  label: string;
  prob: number;
}

export type ArchetypeMix = ArchetypeMixItem;

export interface UnsupervisedGMM {
  algorithm: string;
  n_components: number;
  silhouette_cosine: number;
  davies_bouldin: number;
  nmi_vs_roles: number;
}

export interface MetricDefinition {
  label: string;
  unit: string;
  definition: string;
  tactical_context: string;
  /** Variantes toleradas por el glosario local (src/data/metricGlossary.ts). */
  key?: string;
  tacticalContext?: string;
}

export interface RoleAxis {
  key: MetricKey;
  label: string;
}

export interface ModelMetrics {
  purity_at_5: number;
  role_purity_at_5: number;
  cross_role_neighbor_rate: number;
  /** Fraccion de vecinos top-5 de otra competicion (PL <-> CH). */
  cross_league_neighbor_rate?: number;
}

export interface GraphLink {
  source: number;
  target: number;
  weight: number;
}

export interface ModelData {
  label: string;
  status: string;
  k: number;
  metrics: ModelMetrics;
  /** id del jugador -> coordenadas [x, y] ya escaladas al rango comun. */
  positions: Record<string, [number, number]>;
  links: GraphLink[];
}

export interface PlayerNode {
  id: number;
  x: number;
  y: number;
  name: string;
  team: string;
  league_id: "ENG-PL" | "ENG-CH" | LeagueId;
  position: string;
  role: string;
  cluster_id: number;
  cluster_label: string;
  minutes: number;
  /** Distribucion 4x3 transferida desde arquetipos de PL (sin tracking XY de CH). */
  spatial_imputed?: boolean;
  team_strength_index?: number;
  context_adjusted_score?: number;
  /** Clustering probabilístico GMM sobre el espacio de características. */
  gmm_cluster_id?: number;
  archetype_mix?: ArchetypeMixItem[];
  is_hybrid_profile?: boolean;
  mirrored: boolean;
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
  /** Métricas reales del dataset 2025/26 (por 90' salvo xa / np_xg). */
  passes_completed?: number;
  progressive_passes?: number;
  dribbles_completed?: number;
  key_passes?: number;
  xa?: number;
  np_xg?: number;
  shots_on_target?: number;
  tackles_won?: number;
  interceptions?: number;
  clearances?: number;
  [key: `origin_z${number}`]: number;
  [key: `target_z${number}`]: number;
  [key: string]: string | number | boolean | ArchetypeMixItem[] | undefined;
}

export interface Bounds {
  min: number;
  max: number;
}

export interface ScoutingMeta {
  competition_id?: number;
  season_id?: number;
  season?: string;
  min_minutes?: number;
  matches_used?: number;
  roles: string[];
  role_colors: Record<string, string>;
  cluster_colors: Record<string, string>;
  clusters?: Array<{
    id: number;
    role: string;
    label: string;
    color: string;
    size: number;
  }>;
  axes: RoleAxis[];
  role_axes: Record<string, RoleAxis[]>;
  weights?: { stats: number; patterns: number };
  leagues: Record<LeagueId, League>;
  team_context: Record<string, TeamContext>;
  metric_glossary: Record<string, MetricDefinition>;
  unsupervised_gmm?: UnsupervisedGMM;
  [key: string]: unknown;
}

export interface ScoutingData {
  meta: ScoutingMeta;
  bounds: {
    by_role: Record<string, Record<string, Bounds>>;
    global: Record<string, Bounds>;
  };
  models: Record<ModelKey, ModelData>;
  nodes: PlayerNode[];
  links: GraphLink[];
}
