import os
import json
import numpy as np
import pandas as pd
from sklearn.mixture import GaussianMixture
from sklearn.metrics import silhouette_score, davies_bouldin_score, normalized_mutual_info_score

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
JSON_PATH = os.path.join(BASE_DIR, "scouting_graph_data.json")

with open(JSON_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

nodes_df = pd.DataFrame(data["nodes"])
N = len(nodes_df)
meta = data["meta"]
bounds_by_role = data["bounds"]["by_role"]
spatial_cols = [f"origin_z{i}" for i in range(12)] + [f"target_z{i}" for i in range(12)]

# 1. Matriz de características (0.55 stats enmascaradas + 0.45 espacial)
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

# 2. Gaussian Mixture Model (K=15) para soft-clustering probabilístico
gmm = GaussianMixture(n_components=15, covariance_type="diag", random_state=42, n_init=5)
gmm_labels = gmm.fit_predict(X_feat)
gmm_probs = gmm.predict_proba(X_feat)

sil = silhouette_score(X_feat, gmm_labels, metric="cosine")
dbi = davies_bouldin_score(X_feat, gmm_labels)
nmi = normalized_mutual_info_score(nodes_df["role"], gmm_labels)

comp_to_label = {}
for c in range(15):
    mask = gmm_labels == c
    comp_to_label[c] = nodes_df.loc[mask, "cluster_label"].mode().iloc[0] if mask.any() else f"Arquetipo {c+1}"

for i in range(N):
    probs_i = gmm_probs[i]
    top2_idx = np.argsort(probs_i)[-2:][::-1]
    # Normalizar top-2 o mostrar probabilidades directas > 10%
    archetypes = []
    for c_idx in top2_idx:
        if probs_i[c_idx] >= 0.10:
            archetypes.append({
                "id": int(c_idx),
                "label": str(comp_to_label[int(c_idx)]),
                "prob": round(float(probs_i[c_idx]), 3)
            })
    data["nodes"][i]["gmm_cluster_id"] = int(gmm_labels[i])
    data["nodes"][i]["archetype_mix"] = archetypes
    data["nodes"][i]["is_hybrid_profile"] = bool(probs_i[top2_idx[0]] < 0.65)

data["meta"]["unsupervised_gmm"] = {
    "algorithm": "Gaussian Mixture Model (K=15)",
    "silhouette_cosine": round(float(sil), 4),
    "davies_bouldin": round(float(dbi), 4),
    "nmi_vs_roles": round(float(nmi), 4)
}

with open(JSON_PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print(f"OK: Arquetipos GMM añadidos a {N} jugadores (Silhouette: {sil:.4f} | NMI: {nmi:.4f})")