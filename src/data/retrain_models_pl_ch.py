import os
import json
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.cluster import KMeans
import umap

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INPUT_JSON = os.path.join(BASE_DIR, "scouting_nodes_pl_ch_1516.json")
FINAL_JSON = os.path.join(BASE_DIR, "scouting_graph_data.json")

with open(INPUT_JSON, "r", encoding="utf-8") as f:
    data = json.load(f)

nodes_df = pd.DataFrame(data["nodes"])
meta = data["meta"]
bounds_by_role = data["bounds"]["by_role"]
N = len(nodes_df)
print(f"[1/5] Cargados {N} jugadores (PL + Championship)...", flush=True)

spatial_cols = [f"origin_z{i}" for i in range(12)] + [f"target_z{i}" for i in range(12)]

all_role_metrics = []
for r_axes in meta["role_axes"].values():
    for ax in r_axes:
        key = ax if isinstance(ax, str) else next((v for v in ax.values() if isinstance(v, str) and v in nodes_df.columns), None)
        if key and key not in all_role_metrics:
            all_role_metrics.append(key)

metric_to_idx = {m: i for i, m in enumerate(all_role_metrics)}
M = len(all_role_metrics)

X_stats = np.zeros((N, M), dtype=np.float32)
role_masks = np.zeros((N, M), dtype=np.float32)

for idx, row in nodes_df.iterrows():
    role = row["role"]
    r_bounds = bounds_by_role.get(role, {})
    r_axes = meta["role_axes"].get(role, [])
    for ax in r_axes:
        key = ax if isinstance(ax, str) else next((v for v in ax.values() if isinstance(v, str) and v in nodes_df.columns), None)
        if key in metric_to_idx:
            m_i = metric_to_idx[key]
            b = r_bounds.get(key, {"min": 0.0, "max": 1.0})
            denom = (b["max"] - b["min"]) or 1.0
            val_norm = np.clip((float(row[key]) - b["min"]) / denom, 0.0, 1.0)
            X_stats[idx, m_i] = val_norm
            role_masks[idx, m_i] = 1.0

X_spatial = nodes_df[spatial_cols].values.astype(np.float32)
X_combined = np.hstack([X_stats * np.sqrt(0.55), X_spatial * np.sqrt(0.45)])
norms = np.linalg.norm(X_combined, axis=1, keepdims=True)
norms[norms == 0] = 1.0
X_combined = X_combined / norms

def build_links_and_metrics(emb: np.ndarray, k: int = 5):
    emb_norm = emb / (np.linalg.norm(emb, axis=1, keepdims=True) + 1e-8)
    sim_mat = cosine_similarity(emb_norm)
    np.fill_diagonal(sim_mat, -1.0)

    links = []
    cluster_hits, role_hits, cross_role_hits, cross_league_hits = [], [], [], []
    clusters = nodes_df["cluster_id"].values
    roles = nodes_df["role"].values
    leagues = nodes_df["league_id"].values

    for i in range(N):
        top_idx = np.argsort(sim_mat[i])[-k:][::-1]
        for j in top_idx:
            links.append({
                "source": int(i),
                "target": int(j),
                "weight": round(float(sim_mat[i, j]), 4)
            })
        cluster_hits.append(np.mean(clusters[top_idx] == clusters[i]))
        role_hits.append(np.mean(roles[top_idx] == roles[i]))
        cross_role_hits.append(np.mean(roles[top_idx] != roles[i]))
        cross_league_hits.append(np.mean(leagues[top_idx] != leagues[i]))

    return links, {
        "purity_at_5": round(float(np.mean(cluster_hits)), 4),
        "role_purity_at_5": round(float(np.mean(role_hits)), 4),
        "cross_role_neighbor_rate": round(float(np.mean(cross_role_hits)), 4),
        "cross_league_neighbor_rate": round(float(np.mean(cross_league_hits)), 4)
    }

def project_2d(emb: np.ndarray, seed: int = 42) -> dict:
    reducer = umap.UMAP(n_neighbors=15, min_dist=0.15, metric="cosine", random_state=seed)
    coords = reducer.fit_transform(emb)
    coords = (coords - coords.min(axis=0)) / (coords.max(axis=0) - coords.min(axis=0) + 1e-8) * 200.0 - 100.0
    return {str(i): [round(float(coords[i, 0]), 2), round(float(coords[i, 1]), 2)] for i in range(N)}

print("[2/5] Calculando Cosine Baseline y UMAP + K-Means...", flush=True)
pos_base = project_2d(X_combined, seed=42)
links_base, metrics_base = build_links_and_metrics(X_combined, k=5)

umap_10d = umap.UMAP(n_components=10, n_neighbors=15, min_dist=0.1, metric="cosine", random_state=42).fit_transform(X_combined)
kmeans = KMeans(n_clusters=15, random_state=42, n_init=10)
new_clusters = kmeans.fit_predict(umap_10d)
nodes_df["cluster_id"] = new_clusters
for i in range(N):
    data["nodes"][i]["cluster_id"] = int(new_clusters[i])

links_umap, metrics_umap = build_links_and_metrics(umap_10d, k=5)

print("[3/5] Entrenando GraphSAGE (180 épocas)...", flush=True)
torch.manual_seed(42)
sim_init = cosine_similarity(X_combined)
np.fill_diagonal(sim_init, -1.0)
edge_src, edge_dst = [], []
for i in range(N):
    nbrs = np.argsort(sim_init[i])[-10:]
    for j in nbrs:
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
        h1 = F.dropout(h1, p=0.2, training=self.training)
        h2 = self.lin2(torch.cat([h1, adj @ h1], dim=-1))
        return F.normalize(h2, p=2, dim=-1)

x_tensor = torch.tensor(X_combined, dtype=torch.float32)
sage = SimpleGraphSAGE(X_combined.shape[1])
opt_sage = torch.optim.Adam(sage.parameters(), lr=0.01, weight_decay=1e-4)
pos_pairs = torch.tensor(list(zip(edge_src, edge_dst)), dtype=torch.long)

sage.train()
for _ in range(180):
    opt_sage.zero_grad()
    z = sage(x_tensor, A_norm)
    neg_dst = torch.randint(0, N, (len(pos_pairs),))
    pos_score = (z[pos_pairs[:, 0]] * z[pos_pairs[:, 1]]).sum(dim=-1)
    neg_score = (z[pos_pairs[:, 0]] * z[neg_dst]).sum(dim=-1)
    loss = -F.logsigmoid(pos_score).mean() - F.logsigmoid(-neg_score).mean()
    loss.backward()
    opt_sage.step()

sage.eval()
with torch.no_grad():
    emb_sage = sage(x_tensor, A_norm).numpy()

pos_sage = project_2d(emb_sage, seed=42)
links_sage, metrics_sage = build_links_and_metrics(emb_sage, k=5)

print("[4/5] Entrenando LightGCN bipartito (220 épocas)...", flush=True)
F_dim = M + 24
B_mat = np.hstack([X_stats * role_masks * 0.55, X_spatial * 0.45])
total_nodes = N + F_dim
Adj_bip = np.zeros((total_nodes, total_nodes), dtype=np.float32)
Adj_bip[:N, N:] = B_mat
Adj_bip[N:, :N] = B_mat.T

deg = Adj_bip.sum(axis=1)
deg_inv_sqrt = np.power(deg, -0.5, where=deg > 0)
deg_inv_sqrt[deg == 0] = 0.0
Norm_bip = torch.tensor(deg_inv_sqrt[:, None] * Adj_bip * deg_inv_sqrt[None, :], dtype=torch.float32)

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

lgcn = LightGCN(total_nodes, emb_dim=32, layers=3)
opt_lgcn = torch.optim.Adam(lgcn.parameters(), lr=0.015, weight_decay=1e-4)

u_idx, f_idx = np.where(B_mat > 0.05)
u_t = torch.tensor(u_idx, dtype=torch.long)
f_t = torch.tensor(f_idx + N, dtype=torch.long)

lgcn.train()
for _ in range(220):
    opt_lgcn.zero_grad()
    all_e = lgcn(Norm_bip)
    neg_f = torch.randint(N, total_nodes, (len(u_t),))
    pos_s = (all_e[u_t] * all_e[f_t]).sum(dim=-1)
    neg_s = (all_e[u_t] * all_e[neg_f]).sum(dim=-1)
    bpr_loss = -F.logsigmoid(pos_s - neg_s).mean()
    bpr_loss.backward()
    opt_lgcn.step()

lgcn.eval()
with torch.no_grad():
    emb_lgcn = lgcn(Norm_bip)[:N].numpy()

pos_lgcn = project_2d(emb_lgcn, seed=42)
links_lgcn, metrics_lgcn = build_links_and_metrics(emb_lgcn, k=5)

print("[5/5] Guardando JSON final...", flush=True)
data["models"] = {
    "cosine_baseline": {
        "label": "Cosine Baseline",
        "status": "ready",
        "k": 5,
        "metrics": metrics_base,
        "positions": pos_base,
        "links": links_base
    },
    "umap_clustering": {
        "label": "UMAP + K-Means",
        "status": "ready",
        "k": 5,
        "metrics": metrics_umap,
        "positions": pos_base,
        "links": links_umap
    },
    "graphsage": {
        "label": "GraphSAGE (Inductive GNN)",
        "status": "ready",
        "k": 5,
        "metrics": metrics_sage,
        "positions": pos_sage,
        "links": links_sage
    },
    "lightgcn": {
        "label": "LightGCN (Bipartite)",
        "status": "ready",
        "k": 5,
        "metrics": metrics_lgcn,
        "positions": pos_lgcn,
        "links": links_lgcn
    }
}

with open(FINAL_JSON, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("\n=== RESUMEN COMPARATIVO (916 JUGADORES: PL + CHAMPIONSHIP) ===", flush=True)
for m_key, m_val in data["models"].items():
    print(f"{m_key:18s} -> {m_val['metrics']}", flush=True)
print(f"\nArchivo actualizado: {FINAL_JSON}", flush=True)