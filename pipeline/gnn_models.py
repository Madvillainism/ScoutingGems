#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fase 3: GraphSAGE y LightGCN sobre el dataset de scouting procesado.

El espacio de entrada es comun a ambos modelos: metricas normalizadas dentro
del macro-rol (solo las de ``meta.role_axes``) mas las 24 zonas espaciales
compartidas. Las metricas ajenas al rol se rellenan con el neutro 0.5 para no
penalizar estructuralmente a los jugadores; en LightGCN esas aristas simplemente
no existen (enmascaramiento estricto).
"""

from __future__ import annotations

import numpy as np
import torch
import torch.nn.functional as F
import umap
from scipy.sparse import coo_matrix, diags
from sklearn.metrics.pairwise import cosine_similarity, pairwise_distances
from torch import nn
from torch_geometric.nn import SAGEConv

W_STATS = 0.55
W_PATTERNS = 0.45
K_NEIGHBORS = 10
TOP_K = 5
SEED = 42
HIDDEN_DIM = 64
EMBED_DIM = 32
DROPOUT = 0.2
LIGHTGCN_LAYERS = 3

SPATIAL_PREFIX = "zone_"


def log(msg: str) -> None:
    print(f"[gnn] {msg}", flush=True)


# ---------------------------------------------------------------------------
# CARACTERISTICAS ENMASCARADAS POR ROL
# ---------------------------------------------------------------------------
def build_role_features(
    profiles,
    bounds: dict,
    role_axes: dict,
    spatial_cols: list[str],
) -> tuple[np.ndarray, list[str]]:
    """Vector 0.55 * metricas del rol + 0.45 * 24 zonas espaciales."""
    metric_cols = list(dict.fromkeys(k for keys in role_axes.values() for k in keys))
    features = np.zeros((len(profiles), len(metric_cols) + len(spatial_cols)), dtype=float)
    index = {key: i for i, key in enumerate(metric_cols)}

    for i, (_, row) in enumerate(profiles.iterrows()):
        role = str(row["role"])
        axes = role_axes[role]
        role_bounds = bounds["by_role"][role]
        # Neutro para metricas que no corresponden a este macro-rol.
        features[i, : len(metric_cols)] = W_STATS * 0.5
        for key in axes:
            b = role_bounds[key]
            span = b["max"] - b["min"]
            value = 0.5 if span == 0 else (float(row[key]) - b["min"]) / span
            features[i, index[key]] = W_STATS * float(np.clip(value, 0.0, 1.0))
        features[i, len(metric_cols) :] = W_PATTERNS * row[spatial_cols].to_numpy(float)

    log(f"Features: {features.shape[1]} dimensiones ({len(metric_cols)} metricas + {len(spatial_cols)} zonas)")
    return features, metric_cols + [f"{SPATIAL_PREFIX}{c}" for c in spatial_cols]


def topk_links(sim: np.ndarray, k: int = TOP_K) -> list[dict]:
    """Aristas Top-K no dirigidas, sin duplicados y ordenadas por peso."""
    seen: set[tuple[int, int]] = set()
    links: list[dict] = []
    for i in range(len(sim)):
        for j in np.argsort(sim[i])[::-1][: k + 1]:
            j = int(j)
            if i == j or sim[i, j] <= 0:
                continue
            pair = (min(i, j), max(i, j))
            if pair in seen:
                continue
            seen.add(pair)
            links.append(
                {"source": pair[0], "target": pair[1], "weight": round(float(sim[i, j]), 4)}
            )
    return links


def similarity_from_links(links: list[dict], n: int) -> np.ndarray:
    sim = np.zeros((n, n), dtype=float)
    for link in links:
        i, j = int(link["source"]), int(link["target"])
        sim[i, j] = sim[j, i] = float(link["weight"])
    return sim


def scale_to_reference(coords: np.ndarray, reference: dict) -> list[list[float]]:
    """Reescala una proyeccion 2D al mismo rango visual que el UMAP Fase 2."""
    ref = np.array([[float(v["x"]), float(v["y"])] for v in reference.values()])
    out = np.empty_like(coords, dtype=float)
    for axis in range(2):
        lo, hi = float(ref[:, axis].min()), float(ref[:, axis].max())
        c_lo, c_hi = float(coords[:, axis].min()), float(coords[:, axis].max())
        span = c_hi - c_lo if c_hi > c_lo else 1.0
        out[:, axis] = lo + (coords[:, axis] - c_lo) / span * (hi - lo)
    return [[round(float(x), 2), round(float(y), 2)] for x, y in out]


def project_umap(features: np.ndarray, reference: dict) -> list[list[float]]:
    reducer = umap.UMAP(
        n_components=2,
        n_neighbors=10,
        min_dist=0.15,
        metric="cosine",
        random_state=SEED,
        compatibility_layout=True,
    )
    return scale_to_reference(reducer.fit_transform(features), reference)


# ---------------------------------------------------------------------------
# EVALUACION no supervisada
# ---------------------------------------------------------------------------
def evaluate(sim: np.ndarray, cluster_labels: np.ndarray, roles: np.ndarray) -> dict:
    order = np.argsort(sim, axis=1)[:, ::-1][:, 1 : TOP_K + 1]
    cluster_hits = cluster_labels[order] == cluster_labels[:, None]
    role_hits = roles[order] == roles[:, None]
    return {
        "purity_at_5": round(float(cluster_hits.mean()), 4),
        "role_purity_at_5": round(float(role_hits.mean()), 4),
        "cross_role_neighbor_rate": round(float(1 - role_hits.mean()), 4),
    }


# ---------------------------------------------------------------------------
# MODELO 1: GraphSAGE auto-supervisado (link prediction)
# ---------------------------------------------------------------------------
class GraphSAGEEncoder(nn.Module):
    def __init__(self, in_dim: int):
        super().__init__()
        self.conv1 = SAGEConv(in_dim, HIDDEN_DIM)
        self.conv2 = SAGEConv(HIDDEN_DIM, EMBED_DIM)

    def forward(self, x: torch.Tensor, edge_index: torch.Tensor) -> torch.Tensor:
        h = F.relu(self.conv1(x, edge_index))
        h = F.dropout(h, p=DROPOUT, training=self.training)
        return self.conv2(h, edge_index)


def graphsage_embeddings(
    features: np.ndarray, edges: list[dict], epochs: int = 200
) -> np.ndarray:
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    n = len(features)
    src = np.array([e["source"] for e in edges] + [e["target"] for e in edges])
    dst = np.array([e["target"] for e in edges] + [e["source"] for e in edges])
    edge_index = torch.tensor(np.vstack([src, dst]), dtype=torch.long)
    x = torch.tensor(features, dtype=torch.float)
    pos_src, pos_dst = edge_index[0], edge_index[1]

    model = GraphSAGEEncoder(features.shape[1])
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01, weight_decay=1e-5)
    for epoch in range(epochs):
        model.train()
        z = model(x, edge_index)
        neg_dst = torch.randint(0, n, (pos_src.size(0),))
        positive = (z[pos_src] * z[pos_dst]).sum(dim=1)
        negative = (z[pos_src] * z[neg_dst]).sum(dim=1)
        loss = F.softplus(negative - positive).mean()
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        if (epoch + 1) % 50 == 0:
            log(f"GraphSAGE epoch {epoch + 1}/{epochs} loss={loss.item():.4f}")

    model.eval()
    with torch.no_grad():
        z = model(x, edge_index)
    z = F.normalize(z, p=2, dim=1).numpy()
    log(f"GraphSAGE embeddings: {z.shape}")
    return z


# ---------------------------------------------------------------------------
# MODELO 2: LightGCN sobre grafo bipartito jugador-caracteristica
# ---------------------------------------------------------------------------
class LightGCN(nn.Module):
    def __init__(self, n_nodes: int, dim: int = EMBED_DIM, layers: int = LIGHTGCN_LAYERS):
        super().__init__()
        self.layers = layers
        self.embedding = nn.Embedding(n_nodes, dim)
        nn.init.normal_(self.embedding.weight, std=0.1)

    def forward(self, adjacency: torch.Tensor) -> torch.Tensor:
        e0 = self.embedding.weight
        e = e0
        out = e0 / (self.layers + 1)
        for _ in range(self.layers):
            e = torch.sparse.mm(adjacency, e)
            out = out + e / (self.layers + 1)
        return out


def lightgcn_embeddings(
    profiles,
    bounds: dict,
    role_axes: dict,
    metric_cols: list[str],
    spatial_cols: list[str],
    epochs: int = 300,
) -> np.ndarray:
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    n_players = len(profiles)
    n_features = len(metric_cols) + len(spatial_cols)
    n_total = n_players + n_features
    metric_index = {key: i for i, key in enumerate(metric_cols)}

    rows: list[int] = []
    cols: list[int] = []
    values: list[float] = []
    positive_pairs: set[tuple[int, int]] = set()
    positive_by_player: dict[int, set[int]] = {i: set() for i in range(n_players)}

    for i, (_, row) in enumerate(profiles.iterrows()):
        role = str(row["role"])
        role_bounds = bounds["by_role"][role]
        pairs: list[tuple[int, float]] = []
        for key in role_axes[role]:  # enmascaramiento estricto por rol
            b = role_bounds[key]
            span = b["max"] - b["min"]
            value = 0.5 if span == 0 else (float(row[key]) - b["min"]) / span
            pairs.append((metric_index[key], float(np.clip(value, 0.01, 1.0))))
        for j, key in enumerate(spatial_cols):
            pairs.append((len(metric_cols) + j, float(np.clip(row[key], 0.01, 1.0))))
        for node, weight in pairs:
            rows.extend([i, n_players + node])
            cols.extend([n_players + node, i])
            values.extend([weight, weight])
            positive_pairs.add((i, n_players + node))
            positive_by_player[i].add(n_players + node)

    adjacency = coo_matrix(
        (values, (rows, cols)), shape=(n_total, n_total)
    ).tocsr()
    degree = np.asarray(adjacency.sum(axis=1)).ravel()
    inv_sqrt = diags(1.0 / np.sqrt(np.maximum(degree, 1e-12)))
    normalized = (inv_sqrt @ adjacency @ inv_sqrt).tocoo()
    indices = torch.tensor(
        np.vstack([normalized.row, normalized.col]), dtype=torch.long
    )
    values_t = torch.tensor(normalized.data, dtype=torch.float)
    adjacency_t = torch.sparse_coo_tensor(indices, values_t, (n_total, n_total)).coalesce()

    pos_i = torch.tensor([p[0] for p in positive_pairs], dtype=torch.long)
    pos_j = torch.tensor([p[1] for p in positive_pairs], dtype=torch.long)
    all_features = torch.arange(n_players, n_total)
    feature_sets = [positive_by_player[i] for i in range(n_players)]

    model = LightGCN(n_total)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01, weight_decay=1e-4)
    for epoch in range(epochs):
        model.train()
        emb = model(adjacency_t)
        neg_j = torch.tensor(
            [n_players + int(np.random.randint(0, n_features)) for _ in range(pos_i.size(0))],
            dtype=torch.long,
        )
        # Evitar negativos que ya son aristas positivas del mismo jugador.
        for k in range(pos_i.size(0)):
            player = int(pos_i[k])
            while int(neg_j[k]) in feature_sets[player]:
                neg_j[k] = n_players + np.random.randint(0, n_features)
        positive = (emb[pos_i] * emb[pos_j]).sum(dim=1)
        negative = (emb[pos_i] * emb[neg_j]).sum(dim=1)
        loss = F.softplus(negative - positive).mean()
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        if (epoch + 1) % 50 == 0:
            log(f"LightGCN epoch {epoch + 1}/{epochs} loss={loss.item():.4f}")

    model.eval()
    with torch.no_grad():
        emb = model(adjacency_t)
    player_emb = F.normalize(emb[:n_players], p=2, dim=1).numpy()
    log(f"LightGCN embeddings: {player_emb.shape} · aristas positivas: {len(positive_pairs)}")
    return player_emb


# ---------------------------------------------------------------------------
# ORQUESTACION
# ---------------------------------------------------------------------------
def analyze_gnn(
    profiles,
    features: np.ndarray,
    feature_names: list[str],
    bounds: dict,
    role_axes: dict,
    cluster_labels: np.ndarray,
    reference_positions: dict,
) -> dict:
    """Entrena ambos GNN y devuelve los 4 modelos con estructura identica."""
    metric_cols = [name for name in feature_names if not name.startswith(SPATIAL_PREFIX)]
    spatial_cols = [name for name in feature_names if name.startswith(SPATIAL_PREFIX)]
    roles = profiles["role"].to_numpy()

    # Grafo base k-NN (k=10) sobre el vector combinado.
    base_sim = cosine_similarity(features)
    base_links = topk_links(base_sim, K_NEIGHBORS)
    log(f"Grafo base k-NN: {len(base_links)} aristas")

    # GraphSAGE (una sola sesion de entrenamiento).
    sage_emb = graphsage_embeddings(features, base_links)
    sage_links = topk_links(cosine_similarity(sage_emb), TOP_K)

    # LightGCN (el orden de columnas espaciales se recupera desde los nombres).
    raw_spatial = [name[len(SPATIAL_PREFIX) :] for name in spatial_cols]
    light_emb = lightgcn_embeddings(
        profiles, bounds, role_axes, metric_cols, raw_spatial
    )
    light_links = topk_links(cosine_similarity(light_emb), TOP_K)

    # Similitud del UMAP Fase 2 para evaluacion con Top-5.
    distances = pairwise_distances(
        np.array([[v["x"], v["y"]] for v in reference_positions.values()])
    )
    umap_sim = 1.0 / (1.0 + distances)
    np.fill_diagonal(umap_sim, 0.0)

    matrices = {
        "cosine_baseline": base_sim,
        "umap_clustering": umap_sim,
        "graphsage": similarity_from_links(sage_links, len(profiles)),
        "lightgcn": similarity_from_links(light_links, len(profiles)),
    }
    links_by_model = {
        "cosine_baseline": topk_links(base_sim, TOP_K),
        "umap_clustering": topk_links(umap_sim, TOP_K),
        "graphsage": sage_links,
        "lightgcn": light_links,
    }
    projections = {
        "cosine_baseline": project_umap(features, reference_positions),
        "graphsage": project_umap(sage_emb, reference_positions),
        "lightgcn": project_umap(light_emb, reference_positions),
    }

    labels = {
        "cosine_baseline": "Grafo k-NN (Similitud Coseno)",
        "umap_clustering": "UMAP + Clustering Táctico",
        "graphsage": "GraphSAGE (GNN auto-supervisado)",
        "lightgcn": "LightGCN (Grafo bipartito)",
    }
    models: dict = {}
    for name, sim in matrices.items():
        ids = [str(i) for i in range(len(profiles))]
        if name in projections:
            positions = {i: coords for i, coords in zip(ids, projections[name])}
        else:
            positions = {
                i: [round(float(v["x"]), 2), round(float(v["y"]), 2)]
                for i, v in reference_positions.items()
            }
        models[name] = {
            "label": labels[name],
            "status": "ready",
            "k": TOP_K,
            "metrics": evaluate(sim, cluster_labels, roles),
            "positions": positions,
            "links": links_by_model[name],
        }
        log(f"{name}: {models[name]['metrics']}")
    return models
