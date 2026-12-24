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

export interface ArchetypeDefinition {
  id: number;
  role: string;
  label: string;
  color: string;
  size: number;
}

export interface UnsupervisedGMM {
  algorithm: string;
  n_components: number;
  components_per_role?: number;
  roles?: string[];
  silhouette_cosine: number;
  davies_bouldin: number;
  nmi_vs_roles: number;
  note?: string;
}

export interface DisplayStats {
  [key: string]: number;
}

export interface DisplayStatDefinition {
  label: string;
  unit: string;
  category: string;
  definition: string;
}

export interface TeamStyleScores {
  possession: number;
  progression: number;
  directness: number;
  pressing: number;
  width: number;
  tempo: number;
  [key: string]: number;
}

export interface TeamStyle {
  label: string;
  traits: string[];
  scores: TeamStyleScores;
  matches: number;
  source: string;
  raw?: Record<string, number>;
}

export interface PopularTeam {
  key: string;
  display_name: string;
  available: boolean;
  style: TeamStyle | null;
  note: string;
}

export interface StyleDimension {
  key: string;
  label: string;
}

export interface ProgressionBasis {
  metric_fit: number;
  archetype_fit: number;
  style_fit: number;
  minutes_reliability: number;
}

export interface ClutchComponents {
  base_perf: number | null;
  big_perf: number | null;
  stage_weighted_perf: number | null;
  strong_base_perf?: number | null;
  strong_big_perf?: number | null;
  strong_action_share?: number;
  big_minutes: number;
  big_matches: number;
  ratio: number | null;
  z: number;
  shrink: number;
  available: boolean;
}

export interface ContextAdjustedComponents {
  metric_fit: number;
  age: number | null;
  age_factor: number;
  market_value_available: boolean;
  market_value_factor: number;
  league_factor: number;
  team_factor: number;
  league_id: LeagueId;
  league_tier: number;
  league_elo_weight: number;
  team_strength_index: number;
}

export interface ContextMethod {
  title: string;
  scale: string;
  formula: string;
  metric_fit?: string;
  age_reference_date?: string;
  age_factor_points?: Array<{ age: number; factor: number }>;
  age_note?: string;
  market_value_factor_formula?: string;
  league_factor_formula?: string;
  team_factor_formula?: string;
  interpretation?: string;
  caveats?: string[];
}

export interface ClutchMethod {
  title: string;
  source: string;
  importance_formula?: string;
  round_weight?: string;
  opp_factor?: string;
  stakes_bonus?: string;
  big_stage_index?: string;
  clutch_factor?: string;
  match_performance_formula?: string;
  strong_action_weights?: Record<string, number>;
  strong_action_caps_p90?: Record<string, number>;
  strong_action_share?: number;
  big_match_threshold?: number;
  big_match_minutes_min?: number;
  note?: string;
  limitations?: string[];
}

export interface ModelAdjustment {
  base_models_unchanged: boolean;
  applied_to: string[];
  recommendation_formula: string;
  progression_formula?: string;
  weights: {
    context_gap_penalty: number;
    clutch_weight: number;
    big_stage_weight: number;
    big_stage_reference: number;
    role_mismatch_penalty?: number;
  };
  note?: string;
  caveats?: string[];
}

export interface GraphReprocessingMeta {
  title?: string;
  base_models_unchanged?: boolean;
  adjusted_field?: string;
  inputs?: string[];
  formula?: string;
  per_model?: Record<
    string,
    {
      links: number;
      changed_edges: number;
      changed_edges_pct: number;
      players_with_neighbors: number;
      top5_changed_players: number;
      top5_changed_pct: number;
      mean_weight_delta: number;
    }
  >;
  note?: string;
}

export interface ProgressionMethod {
  horizon_years: number;
  title: string;
  summary: string;
  inputs: string[];
  caveats: string[];
}

export interface MarketValue {
  value_eur: number;
  as_of: string;
  source: string;
  used_in_models: boolean;
}

export interface AgeEnrichmentMeta {
  sources?: string[];
  coverage?: number;
  total?: number;
  by_source?: Record<string, number>;
  note?: string;
}

export interface EnrichmentMeta {
  ages?: AgeEnrichmentMeta;
  display_stats?: {
    source?: string;
    n_metrics?: number;
    note?: string;
  };
  team_styles?: {
    source?: string;
    n_teams?: number;
    dimensions?: StyleDimension[];
    note?: string;
  };
  market_values?: {
    source?: string;
    coverage?: number;
    total?: number;
    used_in_models?: boolean;
    note?: string;
  };
  context_adjusted?: {
    source?: string;
    coverage?: number;
    total?: number;
    used_in_base_models?: boolean;
    used_in_recommendations?: boolean;
    used_in_projection?: boolean;
    note?: string;
  };
  clutch_big_stage?: {
    source?: string;
    coverage?: number;
    total?: number;
    used_in_base_models?: boolean;
    used_in_recommendations?: boolean;
    used_in_projection?: boolean;
    note?: string;
  };
  [key: string]: unknown;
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
  subtitle?: string;
  status: string;
  k: number;
  metrics: ModelMetrics;
  metrics_basis?: string;
  display_order?: number;
  /** id del jugador -> coordenadas [x, y] ya escaladas al rango comun. */
  positions: Record<string, [number, number]>;
  links: GraphLink[];
  /** Aristas reprocesadas con CAI (edad, valor de mercado, liga, TSI), Clutch y Big Stage. */
  adjusted_links?: GraphLink[];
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
  /** Context Adjusted Index normalizado 0..1 (retrocompatible). */
  context_adjusted_score?: number;
  /** Context Adjusted Index 0..100. */
  context_adjusted_index?: number;
  context_adjusted_components?: ContextAdjustedComponents;
  /** Clutch Factor ~0.75..1.25 (neutro 1.0). */
  clutch_factor?: number;
  /** Big Stage Index 0..100 (exposición ponderada a partidos importantes). */
  big_stage_index?: number | null;
  clutch_components?: ClutchComponents | null;
  /** Clustering probabilístico GMM sobre el espacio de características. */
  gmm_cluster_id?: number;
  archetype_mix?: ArchetypeMixItem[];
  archetype_id?: number;
  archetype_label?: string;
  archetype_role?: string;
  archetype_confidence?: number;
  archetype_fit?: number;
  is_hybrid_profile?: boolean;
  /** Fecha completa AAAA-MM-DD para calcular la edad dinámica en el cliente. */
  date_of_birth?: string | null;
  age_source?: string;
  age_confidence?: string;
  market_value?: MarketValue | null;
  display_stats?: DisplayStats | null;
  team_style_label?: string;
  team_style_traits?: string[];
  style_fit?: number;
  progression_basis?: ProgressionBasis;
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
  [key: string]: unknown;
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
  archetypes?: ArchetypeDefinition[];
  team_styles?: Record<string, TeamStyle>;
  popular_teams?: PopularTeam[];
  style_dimensions?: StyleDimension[];
  progression_method?: ProgressionMethod;
  context_method?: ContextMethod;
  clutch_method?: ClutchMethod;
  model_adjustment?: ModelAdjustment;
  graph_reprocessing?: GraphReprocessingMeta;
  display_stat_order?: string[];
  display_stat_glossary?: Record<string, DisplayStatDefinition>;
  enrichment?: EnrichmentMeta;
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
