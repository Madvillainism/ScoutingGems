import os
import glob
import json
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.cluster import KMeans
from sklearn.mixture import GaussianMixture
from sklearn.metrics import silhouette_score, davies_bouldin_score, normalized_mutual_info_score
import umap

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PARQUET_DIR = os.path.join(BASE_DIR, "parquets_2526")
TEMPLATE_JSON = os.path.join(BASE_DIR, "scouting_graph_data.json")
OUT_JSON = os.path.join(BASE_DIR, "scouting_graph_data_2526.json")

# Cargar meta/role_axes de referencia desde tu JSON actual
with open(TEMPLATE_JSON, "r", encoding="utf-8") as f:
    template_data = json.load(f)
meta = template_data["meta"]

POS_TO_ROLE = {
    "Left Centre Back": "Center Back",
    "Right Centre Back": "Center Back",
    "Central Defender": "Center Back",
    "Right Back": "Full Back",
    "Left Back": "Full Back",
    "Right Wing Back": "Full Back",
    "Left Wing Back": "Full Back",
    "Defensive Midfielder": "Defensive/Central Midfielder",
    "Central Midfielder": "Defensive/Central Midfielder",
    "Left Attacking Midfielder": "Attacking Midfielder / Winger",
    "Right Attacking Midfielder": "Attacking Midfielder / Winger",
    "Centre Attacking Midfielder": "Attacking Midfielder / Winger",
    "Left Midfielder": "Attacking Midfielder / Winger",
    "Right Midfielder": "Attacking Midfielder / Winger",
    "Right Winger": "Attacking Midfielder / Winger",
    "Left Winger": "Attacking Midfielder / Winger",
    "Centre Forward": "Forward",
    "Second Striker": "Forward",
}

LEFT_POSITIONS = {
    "Left Centre Back", "Left Back", "Left Wing Back",
    "Left Attacking Midfielder", "Left Midfielder", "Left Winger"
}

TIER_2_KEYWORDS = ["Championship", "Segunda", "2. Bundesliga", "Serie B", "Ligue 2", "Eerste", "League One", "League Two"]

def get_league_code_and_tier(league_name: str, filename: str):
    combined = f"{league_name} {filename}"
    tier = 2 if any(k.lower() in combined.lower() for k in TIER_2_KEYWORDS) else 1
    # Código corto legible (ej. ENG-PL, ENG-CH, ESP-LL, ESP-SD, GER-BL, ITA-SA, FRA-L1)
    clean = os.path.splitext(os.path.basename(filename))[0].replace("_2025-2026", "")
    parts = clean.split("_")
    code = f"{parts[0][:3].upper()}-{''.join(p[0] for p in parts[1:3]).upper()}" if len(parts) > 1 else clean[:8].upper()
    return code, tier

def bin_4x3(x_arr: np.ndarray, y_arr: np.ndarray) -> np.ndarray:
    valid = np.isfinite(x_arr) & np.isfinite(y_arr)
    if not valid.any():
        return np.full(12, 1.0 / 12.0, dtype=np.float32)
    x = np.clip(x_arr[valid], 0.0, 99.999)
    y = np.clip(y_arr[valid], 0.0, 99.999)
    # 4 columnas en X (0..100), 3 filas en Y (0..100) -> 12 celdas ordenadas z0..z11
    col = np.floor(x / 25.0).astype(int)
    row = np.floor(y / (100.0 / 3.0)).astype(int)
    idx = row * 4 + col
    counts = np.bincount(idx, minlength=12).astype(np.float32)
    total = counts.sum()
    return counts / total if total > 0 else np.full(12, 1.0 / 12.0, dtype=np.float32)

parquet_files = sorted(glob.glob(os.path.join(PARQUET_DIR, "*.parquet")))
if not parquet_files:
    raise FileNotFoundError(f"Coloca los archivos .parquet en {PARQUET_DIR}")

all_players = []
team_context_all = {}

USE_COLS = [
    "pv_league_name", "pv_team_full_name", "pv_game_id", "pv_period", "pv_game_clock",
    "pv_home", "pv_current_score", "pv_current_score_opponent",
    "pv_primary_name", "pv_primary_player_id", "pv_primary_player_detailed_position",
    "pv_toucher_player_game_started", "pv_play_type", "pv_success",
    "pv_x", "pv_y", "pv_pass_end_x_q140", "pv_pass_end_y_q141",
    "pv_opta_expected_goals", "pv_expected_assist_q318", "pv_chance_created",
    "pv_penalty_q9", "pv_carry_length"
]

for pq_path in parquet_files:
    fname = os.path.basename(pq_path)
    print(f"Procesando {fname}...", flush=True)
    avail_cols = [c for c in USE_COLS if c in pd.read_parquet(pq_path, columns=[]).columns] if False else USE_COLS
    df = pd.read_parquet(pq_path, columns=[c for c in USE_COLS])
    league_name = str(df["pv_league_name"].dropna().iloc[0])
    league_id, tier = get_league_code_and_tier(league_name, fname)

    # 1. Calcular Team Strength Index (TSI) real desde resultados de partidos del parquet
    game_final = (
        df.sort_values(["pv_period", "pv_game_clock"])
        .groupby(["pv_game_id", "pv_team_full_name"], as_index=False)
        .last()[["pv_game_id", "pv_team_full_name", "pv_current_score", "pv_current_score_opponent"]]
    )
    game_final["pts"] = np.where(
        game_final["pv_current_score"] > game_final["pv_current_score_opponent"], 3,
        np.where(game_final["pv_current_score"] == game_final["pv_current_score_opponent"], 1, 0)
    )
    game_final["gd"] = game_final["pv_current_score"] - game_final["pv_current_score_opponent"]
    standings = game_final.groupby("pv_team_full_name", as_index=False).agg(
        games=("pv_game_id", "count"),
        pts=("pts", "sum"),
        gd=("gd", "sum")
    )
    standings["ppg"] = standings["pts"] / standings["games"].replace(0, 1)
    standings["gd_per_90"] = standings["gd"] / standings["games"].replace(0, 1)
    standings = standings.sort_values(["pts", "gd"], ascending=False).reset_index(drop=True)
    standings["rank"] = standings.index + 1
    max_ppg = standings["ppg"].max() or 3.0
    min_ppg = standings["ppg"].min() or 0.0
    tier_offset = 0.0 if tier == 1 else -0.18
    standings["tsi"] = np.clip(
        0.35 + 0.55 * ((standings["ppg"] - min_ppg) / (max_ppg - min_ppg + 1e-6)) + tier_offset,
        0.15, 0.98
    )

    for _, t_row in standings.iterrows():
        team_context_all[t_row["pv_team_full_name"]] = {
            "league_id": league_id,
            "league_name": league_name,
            "tier": tier,
            "rank": int(t_row["rank"]),
            "ppg": round(float(t_row["ppg"]), 2),
            "gd_per_90": round(float(t_row["gd_per_90"]), 2),
            "team_strength_index": round(float(t_row["tsi"]), 3),
            "status": f"{league_name} #{int(t_row['rank'])}"
        }

    # 2. Calcular minutos reales por jugador y partido
    df_valid = df[df["pv_primary_player_id"].notna() & df["pv_primary_player_detailed_position"].isin(POS_TO_ROLE)].copy()
    game_max_clock = df.groupby("pv_game_id")["pv_game_clock"].max().to_dict()

    p_game = df_valid.groupby(["pv_primary_player_id", "pv_game_id"], as_index=False).agg(
        min_clock=("pv_game_clock", "min"),
        max_clock=("pv_game_clock", "max"),
        started=("pv_toucher_player_game_started", "max")
    )
    p_game["start_sec"] = np.where(p_game["started"] == 1, 0.0, p_game["min_clock"])
    p_game["end_sec"] = np.where(
        p_game["max_clock"] >= p_game["pv_game_id"].map(game_max_clock) - 180,
        p_game["pv_game_id"].map(game_max_clock),
        p_game["max_clock"]
    )
    p_game["mins"] = np.clip((p_game["end_sec"] - p_game["start_sec"]) / 60.0, 1.0, 105.0)
    total_mins = p_game.groupby("pv_primary_player_id")["mins"].sum()
    eligible_ids = set(total_mins[total_mins >= 450.0].index)

    df_elig = df_valid[df_valid["pv_primary_player_id"].isin(eligible_ids)].copy()

    # 3. Extraer métricas /90 y matrices espaciales reales 4x3 por jugador
    for pid, grp in df_elig.groupby("pv_primary_player_id"):
        mins = float(total_mins[pid])
        ninety = mins / 90.0
        name = str(grp["pv_primary_name"].dropna().iloc[0])
        team = str(grp["pv_team_full_name"].mode().iloc[0])
        det_pos = str(grp["pv_primary_player_detailed_position"].mode().iloc[0])
        role = POS_TO_ROLE[det_pos]
        is_left = det_pos in LEFT_POSITIONS

        x_orig = grp["pv_x"].values.astype(np.float32)
        y_orig = grp["pv_y"].values.astype(np.float32)
        if is_left:
            y_orig = 100.0 - y_orig
        origin_z = bin_4x3(x_orig, y_orig)

        passes_ok = grp[(grp["pv_play_type"] == "Pass") & (grp["pv_success"] == 1)]
        x_targ = passes_ok["pv_pass_end_x_q140"].values.astype(np.float32)
        y_targ = passes_ok["pv_pass_end_y_q141"].values.astype(np.float32)
        if is_left:
            y_targ = 100.0 - y_targ
        target_z = bin_4x3(x_targ, y_targ)

        non_pen = grp["pv_penalty_q9"].fillna(0) != 1
        np_xg = float(grp.loc[non_pen, "pv_opta_expected_goals"].fillna(0).sum()) / ninety
        xa = float(grp["pv_expected_assist_q318"].fillna(0).sum()) / ninety
        key_passes = float(grp["pv_chance_created"].fillna(0).sum()) / ninety
        sot = float(((grp["pv_play_type"].isin(["AttemptSaved", "Goal"])) & non_pen).sum()) / ninety
        tackles = float(((grp["pv_play_type"] == "Tackle") & (grp["pv_success"] == 1)).sum()) / ninety
        interceptions = float(grp["pv_play_type"].isin(["Interception", "BlockedPass"]).sum()) / ninety
        clearances = float((grp["pv_play_type"] == "Clearance").sum()) / ninety
        dribbles = float(((grp["pv_play_type"] == "TakeOn") & (grp["pv_success"] == 1)).sum()) / ninety
        prog_passes = float((
            (grp["pv_play_type"] == "Pass") & (grp["pv_success"] == 1) &
            ((grp["pv_pass_end_x_q140"] - grp["pv_x"]) >= 12.0)
        ).sum()) / ninety
        passes_cmp = float(len(passes_ok)) / ninety

        tsi = team_context_all.get(team, {}).get("team_strength_index", 0.5)

        all_players.append({
            "name": name,
            "team": team,
            "league_id": league_id,
            "league_name": league_name,
            "position": det_pos,
            "role": role,
            "minutes": int(round(mins)),
            "team_strength_index": tsi,
            "mirrored": is_left,
            "spatial_imputed": False,
            # Métricas compatibles con role_axes
            "np_xg": round(np_xg, 3),
            "xa": round(xa, 3),
            "key_passes": round(key_passes, 3),
            "shots_on_target": round(sot, 3),
            "tackles_won": round(tackles, 3),
            "interceptions": round(interceptions, 3),
            "clearances": round(clearances, 3),
            "dribbles_completed": round(dribbles, 3),
            "progressive_passes": round(prog_passes, 3),
            "passes_completed": round(passes_cmp, 3),
            **{f"origin_z{i}": round(float(origin_z[i]), 4) for i in range(12)},
            **{f"target_z{i}": round(float(target_z[i]), 4) for i in range(12)},
        })

nodes_df = pd.DataFrame(all_players).sort_values("minutes", ascending=False).drop_duplicates(subset=["name", "league_id"]).reset_index(drop=True)
N = len(nodes_df)
print(f"\nTotal jugadores elegibles (>=450 min) en 2025/26: {N}")

# 4. Calcular bounds por rol dinámicamente (percentil 98 para evitar outliers extremos)
all_role_metrics = []
for r_axes in meta["role_axes"].values():
    for ax in r_axes:
        key = ax if isinstance(ax, str) else next((v for v in ax.values() if isinstance(v, str)), None)
        if key and key not in all_role_metrics:
            all_role_metrics.append(key)

# Asegurar que todas las columnas requeridas por role_axes existan en nodes_df
for m in all_role_metrics:
    if m not in nodes_df.columns:
        nodes_df[m] = 0.0

bounds_by_role = {}
for role in nodes_df["role"].unique():
    sub = nodes_df[nodes_df["role"] == role]
    bounds_by_role[role] = {}
    for m in all_role_metrics:
        bounds_by_role[role][m] = {
            "min": round(float(sub[m].min()), 3),
            "max": round(float(np.percentile(sub[m], 98)) or 1.0, 3)
        }

# 5. Construir X_stats + X_spatial y ajustar GMM + 4 Modelos (Cosine, UMAP, GraphSAGE, LightGCN)
spatial_cols = [f"origin_z{i}" for i in range(12)] + [f"target_z{i}" for i in range(12)]
M = len(all_role_metrics)
X_stats = np.zeros((N, M), dtype=np.float32)
role_masks = np.zeros((N, M), dtype=np.float32)

for idx, row in nodes_df.iterrows():
    role = row["role"]
    r_bounds = bounds_by_role[role]
    for ax in meta["role_axes"].get(role, []):
        key = ax if isinstance(ax, str) else next((v for v in ax.values() if isinstance(v, str)), None)
        if key in all_role_metrics:
            m_i = all_role_metrics.index(key)
            b = r_bounds[key]
            denom = (b["max"] - b["min"]) or 1.0
            X_stats[idx, m_i] = np.clip((float(row[key]) - b["min"]) / denom, 0.0, 1.0)
            role_masks[idx, m_i] = 1.0

X_spatial = nodes_df[spatial_cols].values.astype(np.float32)
X_combined = np.hstack([X_stats * np.sqrt(0.55), X_spatial * np.sqrt(0.45)])
norms = np.linalg.norm(X_combined, axis=1, keepdims=True)
norms[norms == 0] = 1.0
X_combined /= norms

# GMM K=15 para arquetipos probabilísticos
gmm = GaussianMixture(n_components=15, covariance_type="diag", random_state=42, n_init=5)
gmm_labels = gmm.fit_predict(X_combined)
gmm_probs = gmm.predict_proba(X_combined)

# Etiquetar cada clúster por rol dominante + número de variante
comp_labels = {}
for c in range(15):
    mask = gmm_labels == c
    dom_role = nodes_df.loc[mask, "role"].mode().iloc[0] if mask.any() else "Hybrid"
    comp_labels[c] = f"{dom_role} · Perfil {c + 1}"

nodes_out = []
for i, row in nodes_df.iterrows():
    probs_i = gmm_probs[i]
    top2 = np.argsort(probs_i)[-2:][::-1]
    archetypes = [
        {"id": int(c), "label": comp_labels[int(c)], "prob": round(float(probs_i[c]), 3)}
        for c in top2 if probs_i[c] >= 0.10
    ]
    raw_score = float(X_stats[i][role_masks[i] == 1].mean()) if (role_masks[i] == 1).any() else 0.5
    diff_mult = 1.0 + 0.25 * (0.5 - row["team_strength_index"])
    adj_score = round(float(np.clip(raw_score * diff_mult * 0.78, 0.0, 1.0)), 3)

    rec = row.to_dict()
    rec["id"] = int(i)
    rec["cluster_id"] = int(gmm_labels[i])
    rec["cluster_label"] = comp_labels[int(gmm_labels[i])]
    rec["context_adjusted_score"] = adj_score
    rec["gmm_cluster_id"] = int(gmm_labels[i])
    rec["archetype_mix"] = archetypes
    rec["is_hybrid_profile"] = bool(probs_i[top2[0]] < 0.65)
    nodes_out.append(rec)

print("Calculando embeddings y grafos (Cosine, UMAP, GraphSAGE, LightGCN)...", flush=True)

def build_links_and_metrics(emb: np.ndarray, k: int = 5):
    emb_norm = emb / (np.linalg.norm(emb, axis=1, keepdims=True) + 1e-8)
    sim_mat = cosine_similarity(emb_norm)
    np.fill_diagonal(sim_mat, -1.0)
    links, c_hits, r_hits, cr_hits, cl_hits = [], [], [], [], []
    clusters = nodes_df["role"].values
    leagues = nodes_df["league_id"].values
    g_clusters = gmm_labels

    for i in range(N):
        top_idx = np.argsort(sim_mat[i])[-k:][::-1]
        for j in top_idx:
            links.append({"source": int(i), "target": int(j), "weight": round(float(sim_mat[i, j]), 4)})
        c_hits.append(np.mean(g_clusters[top_idx] == g_clusters[i]))
        r_hits.append(np.mean(clusters[top_idx] == clusters[i]))
        cr_hits.append(np.mean(clusters[top_idx] != clusters[i]))
        cl_hits.append(np.mean(leagues[top_idx] != leagues[i]))

    return links, {
        "purity_at_5": round(float(np.mean(c_hits)), 4),
        "role_purity_at_5": round(float(np.mean(r_hits)), 4),
        "cross_role_neighbor_rate": round(float(np.mean(cr_hits)), 4),
        "cross_league_neighbor_rate": round(float(np.mean(cl_hits)), 4)
    }

def project_2d(emb: np.ndarray) -> dict:
    coords = umap.UMAP(n_neighbors=15, min_dist=0.15, metric="cosine", random_state=42).fit_transform(emb)
    coords = (coords - coords.min(axis=0)) / (coords.max(axis=0) - coords.min(axis=0) + 1e-8) * 200.0 - 100.0
    return {str(i): [round(float(coords[i, 0]), 2), round(float(coords[i, 1]), 2)] for i in range(N)}

pos_base = project_2d(X_combined)
links_base, metrics_base = build_links_and_metrics(X_combined)

umap_10d = umap.UMAP(n_components=10, n_neighbors=15, min_dist=0.1, metric="cosine", random_state=42).fit_transform(X_combined)
links_umap, metrics_umap = build_links_and_metrics(umap_10d)

# GraphSAGE
torch.manual_seed(42)
sim_init = cosine_similarity(X_combined)
np.fill_diagonal(sim_init, -1.0)
edge_src, edge_dst = [], []
for i in range(N):
    for j in np.argsort(sim_init[i])[-10:]:
        edge_src.extend([i, j])
        edge_dst.extend([j, i])

A = torch.zeros((N, N), dtype=torch.float32)
A[edge_src, edge_dst] = 1.0
A.fill_diagonal_(1.0)
A_norm = A / A.sum(dim=1, keepdim=True)

class SimpleGraphSAGE(nn.Module):
    def __init__(self, in_dim, hid_dim=64, out_dim=32):
        super().__init__()
        self.lin1 = nn.Linear(in_dim * 2, hid_dim)
        self.lin2 = nn.Linear(hid_dim * 2, out_dim)
    def forward(self, x, adj):
        h1 = F.relu(self.lin1(torch.cat([x, adj @ x], dim=-1)))
        h2 = self.lin2(torch.cat([h1, adj @ h1], dim=-1))
        return F.normalize(h2, p=2, dim=-1)

x_t = torch.tensor(X_combined, dtype=torch.float32)
sage = SimpleGraphSAGE(X_combined.shape[1])
opt_s = torch.optim.Adam(sage.parameters(), lr=0.01, weight_decay=1e-4)
pos_pairs = torch.tensor(list(zip(edge_src, edge_dst)), dtype=torch.long)

for _ in range(180):
    opt_s.zero_grad()
    z = sage(x_t, A_norm)
    neg_dst = torch.randint(0, N, (len(pos_pairs),))
    loss = -F.logsigmoid((z[pos_pairs[:, 0]] * z[pos_pairs[:, 1]]).sum(-1)).mean() - F.logsigmoid(-(z[pos_pairs[:, 0]] * z[neg_dst]).sum(-1)).mean()
    loss.backward()
    opt_s.step()

with torch.no_grad():
    emb_sage = sage(x_t, A_norm).numpy()
pos_sage = project_2d(emb_sage)
links_sage, metrics_sage = build_links_and_metrics(emb_sage)

# LightGCN
F_dim = M + 24
B_mat = np.hstack([X_stats * role_masks * 0.55, X_spatial * 0.45])
total_nodes = N + F_dim
Adj_bip = np.zeros((total_nodes, total_nodes), dtype=np.float32)
Adj_bip[:N, N:] = B_mat
Adj_bip[N:, :N] = B_mat.T
deg = Adj_bip.sum(axis=1)
deg_inv = np.power(deg, -0.5, where=deg > 0)
deg_inv[deg == 0] = 0.0
Norm_bip = torch.tensor(deg_inv[:, None] * Adj_bip * deg_inv[None, :], dtype=torch.float32)

class LightGCN(nn.Module):
    def __init__(self, num_nodes, emb_dim=32, layers=3):
        super().__init__()
        self.emb = nn.Embedding(num_nodes, emb_dim)
        nn.init.xavier_uniform_(self.emb.weight)
        self.layers = layers
    def forward(self, norm_adj):
        e = self.emb.weight
        embs = [e]
        for _ in range(self.layers):
            e = norm_adj @ e
            embs.append(e)
        return torch.stack(embs, dim=0).mean(dim=0)

lgcn = LightGCN(total_nodes)
opt_l = torch.optim.Adam(lgcn.parameters(), lr=0.015, weight_decay=1e-4)
u_idx, f_idx = np.where(B_mat > 0.05)
u_t, f_t = torch.tensor(u_idx, dtype=torch.long), torch.tensor(f_idx + N, dtype=torch.long)

for _ in range(220):
    opt_l.zero_grad()
    all_e = lgcn(Norm_bip)
    neg_f = torch.randint(N, total_nodes, (len(u_t),))
    loss = -F.logsigmoid((all_e[u_t] * all_e[f_t]).sum(-1) - (all_e[u_t] * all_e[neg_f]).sum(-1)).mean()
    loss.backward()
    opt_l.step()

with torch.no_grad():
    emb_lgcn = lgcn(Norm_bip)[:N].numpy()
pos_lgcn = project_2d(emb_lgcn)
links_lgcn, metrics_lgcn = build_links_and_metrics(emb_lgcn)

meta["season"] = "2025/2026"
meta["team_context"] = team_context_all

final_payload = {
    "meta": meta,
    "bounds": {"by_role": bounds_by_role},
    "nodes": nodes_out,
    "models": {
        "cosine_baseline": {"label": "Cosine Baseline", "status": "ready", "k": 5, "metrics": metrics_base, "positions": pos_base, "links": links_base},
        "umap_clustering": {"label": "UMAP + K-Means", "status": "ready", "k": 5, "metrics": metrics_umap, "positions": pos_base, "links": links_umap},
        "graphsage": {"label": "GraphSAGE (Inductive GNN)", "status": "ready", "k": 5, "metrics": metrics_sage, "positions": pos_sage, "links": links_sage},
        "lightgcn": {"label": "LightGCN (Bipartite)", "status": "ready", "k": 5, "metrics": metrics_lgcn, "positions": pos_lgcn, "links": links_lgcn}
    }
}

with open(OUT_JSON, "w", encoding="utf-8") as f:
    json.dump(final_payload, f, ensure_ascii=False, indent=2)

print(f"\nOK: Dataset 2025/26 multi-liga exportado en {OUT_JSON} ({N} jugadores)")