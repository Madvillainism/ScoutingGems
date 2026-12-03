import os
import json
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.mixture import GaussianMixture
from sklearn.metrics import silhouette_score, davies_bouldin_score, normalized_mutual_info_score
from mplsoccer import Pitch

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
JSON_PATH = os.path.join(BASE_DIR, "scouting_graph_data.json")
FIG_DIR = os.path.join(BASE_DIR, "figures_tfm")
os.makedirs(FIG_DIR, exist_ok=True)

with open(JSON_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

nodes_df = pd.DataFrame(data["nodes"])
N = len(nodes_df)

# 1. Reconstruir matriz de features para ajustar GMM sobre el espacio latente
spatial_cols = [f"origin_z{i}" for i in range(12)] + [f"target_z{i}" for i in range(12)]
bounds_by_role = data["bounds"]["by_role"]
meta = data["meta"]

all_role_metrics = []
for r_axes in meta["role_axes"].values():
    for ax in r_axes:
        key = ax if isinstance(ax, str) else next((v for v in ax.values() if isinstance(v, str) and v in nodes_df.columns), None)
        if key and key not in all_role_metrics:
            all_role_metrics.append(key)

X_stats = np.zeros((N, len(all_role_metrics)), dtype=np.float32)
for idx, row in nodes_df.iterrows():
    role = row["role"]
    r_bounds = bounds_by_role.get(role, {})
    for ax in meta["role_axes"].get(role, []):
        key = ax if isinstance(ax, str) else next((v for v in ax.values() if isinstance(v, str) and v in nodes_df.columns), None)
        if key in all_role_metrics:
            m_i = all_role_metrics.index(key)
            b = r_bounds.get(key, {"min": 0.0, "max": 1.0})
            denom = (b["max"] - b["min"]) or 1.0
            X_stats[idx, m_i] = np.clip((float(row[key]) - b["min"]) / denom, 0.0, 1.0)

X_spatial = nodes_df[spatial_cols].values.astype(np.float32)
X_feat = np.hstack([X_stats * np.sqrt(0.55), X_spatial * np.sqrt(0.45)])

# 2. Modelo No Supervisado Probabilístico: Gaussian Mixture Model (K=15)
gmm = GaussianMixture(n_components=15, covariance_type="diag", random_state=42, n_init=5)
gmm_labels = gmm.fit_predict(X_feat)
gmm_probs = gmm.predict_proba(X_feat)

sil = silhouette_score(X_feat, gmm_labels, metric="cosine")
dbi = davies_bouldin_score(X_feat, gmm_labels)
nmi = normalized_mutual_info_score(nodes_df["role"], gmm_labels)

print(f"GMM (K=15) -> Silhouette (cosine): {sil:.4f} | Davies-Bouldin: {dbi:.4f} | NMI vs Roles: {nmi:.4f}")

# Mapear cada componente GMM al cluster_label dominante existente
comp_to_label = {}
for c in range(15):
    mask = gmm_labels == c
    if mask.any():
        comp_to_label[c] = nodes_df.loc[mask, "cluster_label"].mode().iloc[0]
    else:
        comp_to_label[c] = f"Arquetipo Latente {c + 1}"

# Guardar mezcla de arquetipos (top-2) en cada nodo
for i in range(N):
    probs_i = gmm_probs[i]
    top2_idx = np.argsort(probs_i)[-2:][::-1]
    archetypes = []
    for c_idx in top2_idx:
        if probs_i[c_idx] >= 0.12:
            archetypes.append({
                "id": int(c_idx),
                "label": comp_to_label[int(c_idx)],
                "prob": round(float(probs_i[c_idx]), 3)
            })
    data["nodes"][i]["gmm_cluster_id"] = int(gmm_labels[i])
    data["nodes"][i]["archetype_mix"] = archetypes
    data["nodes"][i]["is_hybrid_profile"] = bool(probs_i[top2_idx[0]] < 0.65)

data["meta"]["unsupervised_gmm"] = {
    "algorithm": "Gaussian Mixture Model (diag)",
    "n_components": 15,
    "silhouette_cosine": round(float(sil), 4),
    "davies_bouldin": round(float(dbi), 4),
    "nmi_vs_roles": round(float(nmi), 4)
}

with open(JSON_PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

# 3. Visualización mplsoccer: Comparativa de ocupación 4x3 (PL real vs CH prior espacial)
def plot_player_spatial_4x3(player_row: pd.Series, filename: str):
    origin_grid = np.array([player_row[f"origin_z{i}"] for i in range(12)]).reshape(3, 4)
    target_grid = np.array([player_row[f"target_z{i}"] for i in range(12)]).reshape(3, 4)

    pitch = Pitch(pitch_type="statsbomb", pitch_color="#0b1120", line_color="#475569", linewidth=1.2)
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.6), facecolor="#0b1120")

    for ax, grid, title, cmap in zip(
        axes,
        [origin_grid, target_grid],
        ["Zona de Origen de Acción (4×3)", "Zona de Destino / Progresión (4×3)"],
        ["YlGnBu", "YlOrRd"]
    ):
        pitch.draw(ax=ax)
        bin_stat = pitch.bin_statistic([0], [0], bins=(4, 3))
        bin_stat["statistic"] = grid
        pitch.heatmap(bin_stat, ax=ax, cmap=cmap, edgecolors="#1e293b", alpha=0.85)
        pitch.label_heatmap(
            bin_stat, ax=ax, str_format="{:.1%}",
            color="white", fontsize=9, fontweight="bold", ha="center", va="center"
        )
        ax.set_title(title, color="#f8fafc", fontsize=11, pad=8)

    tag = "Prior Espacial (Tier 2 EFL)" if player_row.get("spatial_imputed") else "Tracking Real StatsBomb (PL)"
    fig.suptitle(
        f"{player_row['name']} ({player_row['team']} · {player_row['role']}) — {tag}",
        color="#38bdf8", fontsize=13, fontweight="bold", y=0.98
    )
    plt.tight_layout()
    out_fig = os.path.join(FIG_DIR, filename)
    plt.savefig(out_fig, dpi=300, facecolor="#0b1120")
    plt.close(fig)
    print(f"Figura guardada: {out_fig}")

# Generar ejemplo de PL y ejemplo de Championship
pl_sample = nodes_df[nodes_df["league_id"] == "ENG-PL"].iloc[0]
ch_sample = nodes_df[nodes_df["league_id"] == "ENG-CH"].iloc[0]
plot_player_spatial_4x3(pl_sample, "spatial_4x3_pl_sample.png")
plot_player_spatial_4x3(ch_sample, "spatial_4x3_ch_prior_sample.png")