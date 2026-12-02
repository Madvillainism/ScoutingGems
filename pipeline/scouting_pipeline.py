#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pipeline unificado de scouting: ingesta -> features -> grafo k-NN -> JSON.

Fase 1: Premier League 2015/16, todas las posiciones de campo agrupadas en
5 macro-roles, normalizacion intra-rol y exportacion a
``src/data/scouting_graph_data.json``.

Uso:
    python pipeline/scouting_pipeline.py

Toda la configuracion relevante esta al inicio de este archivo. El cuaderno
``pipeline/build_graph.ipynb`` importa estas mismas funciones para uso exploratorio.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from multiprocessing import Pool
from pathlib import Path

import networkx as nx
import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.preprocessing import StandardScaler
from statsbombpy import sb

# ---------------------------------------------------------------------------
# CONFIGURACION (variables al inicio, como pide el TFM)
# ---------------------------------------------------------------------------
COMPETITION_ID = 2  # Premier League
SEASON_ID = 27  # 2015/16
SEASON_LABEL = "Premier League 2015/16"

MAX_MATCHES = None  # None = competicion completa; p.ej. 120 para un muestreo rapido
MIN_MINUTES = 450  # filtro minimo de minutos jugados

K_NEIGHBORS = 4  # vecinos por nodo en el grafo k-NN
SIM_THRESHOLD = 0.45  # similitud minima para crear arista

W_STATS = 0.55  # peso de los indicadores estadisticos
W_PATTERNS = 0.45  # peso de las firmas espaciales de pase (4x3)

RANDOM_SEED = 42

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_PATH = ROOT / "src" / "data" / "scouting_graph_data.json"
CACHE_DIR = Path(__file__).resolve().parent / ".cache" / "events"
DOWNLOAD_WORKERS = min(8, os.cpu_count() or 4)

# Macro-roles tacticos. Las posiciones de StatsBomb se mapean a estos 5 grupos.
MACRO_ROLES = [
    "Center Back",
    "Full Back",
    "Defensive/Central Midfielder",
    "Attacking Midfielder / Winger",
    "Forward",
]

ROLE_POSITIONS: dict[str, tuple[str, ...]] = {
    "Center Back": (
        "Center Back",
        "Left Center Back",
        "Right Center Back",
    ),
    "Full Back": (
        "Right Back",
        "Left Back",
        "Right Wing Back",
        "Left Wing Back",
    ),
    "Defensive/Central Midfielder": (
        "Defensive Midfielder",
        "Central Midfielder",
        "Center Midfield",
        "Left Defensive Midfield",
        "Right Defensive Midfield",
        "Center Defensive Midfield",
        "Left Center Midfield",
        "Right Center Midfield",
    ),
    "Attacking Midfielder / Winger": (
        "Attacking Midfielder",
        "Center Attacking Midfield",
        "Left Attacking Midfield",
        "Right Attacking Midfield",
        "Right Midfield",
        "Left Midfield",
        "Left Wing",
        "Right Wing",
    ),
    "Forward": (
        "Center Forward",
        "Left Center Forward",
        "Right Center Forward",
        "Striker",
        "Second Striker",
        "Left Forward",
        "Right Forward",
    ),
}

# Roles con simetria especular en el eje Y (0-80) para unificar bandas.
MIRROR_ROLES = {"Full Back", "Attacking Midfielder / Winger"}

# Ejes del radar / indicadores por 90 minutos.
AXES = [
    {"key": "pass_acc", "label": "Prec. Pase %"},
    {"key": "passes_p90", "label": "Pases/90"},
    {"key": "prog_passes_p90", "label": "Pases Prog/90"},
    {"key": "crosses_p90", "label": "Centros/90"},
    {"key": "key_passes_p90", "label": "Pases Clave/90"},
    {"key": "carries_p90", "label": "Conducciones/90"},
    {"key": "def_actions_p90", "label": "Acc. Def/90"},
    {"key": "shots_p90", "label": "Tiros/90"},
    {"key": "clearances_p90", "label": "Despejes/90"},
    {"key": "interceptions_p90", "label": "Intercepciones/90"},
]
STAT_COLS = [a["key"] for a in AXES]

# Ejes del radar que aportan informacion para cada macro-rol. Un delantero no
# necesita medir despejes ni un central centros/tiros.
ROLE_AXES: dict[str, tuple[str, ...]] = {
    "Center Back": (
        "pass_acc", "passes_p90", "prog_passes_p90", "clearances_p90",
        "interceptions_p90", "def_actions_p90", "carries_p90",
    ),
    "Full Back": (
        "pass_acc", "passes_p90", "prog_passes_p90", "crosses_p90",
        "key_passes_p90", "def_actions_p90", "carries_p90",
    ),
    "Defensive/Central Midfielder": (
        "pass_acc", "passes_p90", "prog_passes_p90", "key_passes_p90",
        "interceptions_p90", "def_actions_p90", "carries_p90",
    ),
    "Attacking Midfielder / Winger": (
        "pass_acc", "passes_p90", "prog_passes_p90", "crosses_p90",
        "key_passes_p90", "carries_p90", "shots_p90",
    ),
    "Forward": (
        "pass_acc", "passes_p90", "prog_passes_p90", "key_passes_p90",
        "carries_p90", "shots_p90",
    ),
}
PATTERN_COLS = [f"{side}_z{i}" for side in ("origin", "target") for i in range(12)]

# Paleta Aston Villa por macro-rol (claret / cyan + complementarios accesibles).
ROLE_COLORS = {
    "Center Back": "#670E36",
    "Full Back": "#95BFE5",
    "Defensive/Central Midfielder": "#F77F00",
    "Attacking Midfielder / Winger": "#C8102E",
    "Forward": "#38BDF8",
}


def log(msg: str) -> None:
    print(f"[scouting] {msg}", flush=True)


# ---------------------------------------------------------------------------
# 1. INGESTA
# ---------------------------------------------------------------------------
EVENT_COLUMNS = [
    "id",
    "match_id",
    "period",
    "minute",
    "second",
    "type",
    "team",
    "player",
    "position",
    "location",
    "pass_outcome",
    "pass_end_location",
    "pass_cross",
    "pass_shot_assist",
]


def fetch_match(match_id: int) -> pd.DataFrame:
    """Descarga un partido y guarda solo las columnas utiles en cache local."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"{match_id}.pkl"
    if cache_file.exists():
        return pd.read_pickle(cache_file)
    frame = sb.events(match_id=int(match_id))
    if "match_id" not in frame.columns:
        frame["match_id"] = match_id
    frame = frame.reindex(columns=EVENT_COLUMNS)
    frame.to_pickle(cache_file)
    return frame


def load_events(
    competition_id: int = COMPETITION_ID,
    season_id: int = SEASON_ID,
    max_matches: int | None = MAX_MATCHES,
) -> tuple[pd.DataFrame, pd.DataFrame, int]:
    """Descarga partidos y eventos de StatsBomb Open Data.

    Solo se conservan las columnas necesarias para las características: un
    partido completo tiene ~50 columnas y la temporada completa no cabe en
    memoria si se acumulan todas. Los partidos se descargan en paralelo y se
    cachean en ``pipeline/.cache/events`` para reruns rapidos.
    """
    matches = sb.matches(competition_id=competition_id, season_id=season_id)
    match_ids = [int(m) for m in matches["match_id"].tolist()]
    if max_matches is not None:
        match_ids = match_ids[:max_matches]

    log(f"Partidos a procesar: {len(match_ids)} de {len(matches)} ({DOWNLOAD_WORKERS} workers)")
    with Pool(DOWNLOAD_WORKERS) as pool:
        frames = pool.map(fetch_match, match_ids)
        log(f"  eventos descargados: {len(frames)}/{len(match_ids)} partidos")
    events = pd.concat(frames, ignore_index=True)
    events[["minute", "second"]] = events[["minute", "second"]].fillna(0).astype("float32")
    log(f"Eventos cargados: {len(events):,} · columnas: {len(events.columns)}")
    return matches, events, len(match_ids)


# ---------------------------------------------------------------------------
# 2. INGENIERIA DE CARACTERISTICAS
# ---------------------------------------------------------------------------
def assign_macro_role(position: str) -> str | None:
    for role, positions in ROLE_POSITIONS.items():
        if position in positions:
            return role
    return None  # porteros y posiciones no mapeadas quedan fuera


def _count(df: pd.DataFrame, mask: pd.Series) -> int:
    return int(mask.sum())


def build_player_profiles(
    events: pd.DataFrame, min_minutes: int | None = None
) -> pd.DataFrame:
    """Construye un perfil por jugador con 8 metricas + firmas espaciales 4x3."""
    min_minutes = MIN_MINUTES if min_minutes is None else min_minutes
    df = events.dropna(subset=["player", "position"]).copy()
    df["macro_role"] = df["position"].map(assign_macro_role)
    df = df[df["macro_role"].notna()].copy()

    # Minutos aproximados: suma del ultimo minuto registrado en cada partido.
    minutes_by_match = (
        df.groupby(["match_id", "player"], dropna=False)["minute"]
        .max()
        .reset_index()
        .groupby("player")["minute"]
        .sum()
    )
    valid = minutes_by_match[minutes_by_match >= min_minutes].index
    df = df[df["player"].isin(valid)].copy()
    log(f"Jugadores con >= {min_minutes} min: {len(valid)}")
    if len(valid) == 0:
        columns = ["id", "name", "team", "position", "role", "minutes", "mirrored"]
        return pd.DataFrame(columns=columns + STAT_COLS + PATTERN_COLS)

    rows: list[dict] = []
    for player, group in df.groupby("player", sort=True):
        mins = float(minutes_by_match[player])
        per_90 = 90.0 / max(mins, 1.0)

        primary_role = group["macro_role"].mode()[0]
        primary_position = group["position"].mode()[0]
        primary_team = group["team"].mode()[0]
        # Simetria especular para laterales y extremos/mediapuntas.
        mirrored = primary_role in MIRROR_ROLES and "Left" in primary_position

        passes = group[group["type"] == "Pass"].copy()
        completed = passes[passes["pass_outcome"].isna()]

        start_locs = np.array(
            [v for v in passes["location"].tolist() if isinstance(v, (list, tuple))],
            dtype=float,
        ).reshape(-1, 2)
        end_locs = np.array(
            [
                v
                for v in passes["pass_end_location"].tolist()
                if isinstance(v, (list, tuple))
            ],
            dtype=float,
        ).reshape(-1, 2)

        n_passes = len(passes)
        n_complete = len(completed)
        if mirrored:
            for arr in (start_locs, end_locs):
                if len(arr):
                    arr[:, 1] = 80.0 - arr[:, 1]

        # Pases progresivos: avance >= 15 yardas hacia la porteria rival.
        if len(start_locs) and len(end_locs):
            n = min(len(start_locs), len(end_locs))
            prog = int(np.sum((end_locs[:n, 0] - start_locs[:n, 0]) >= 15))
        else:
            prog = 0

        def flag(col: str) -> pd.Series:
            if col not in completed.columns:
                return pd.Series(dtype=bool)
            return completed[col].fillna(False).astype(bool)

        crosses = _count(completed, flag("pass_cross"))
        key_passes = _count(completed, flag("pass_shot_assist"))
        carries = _count(group, group["type"] == "Carry")
        shots = _count(group, group["type"] == "Shot")
        defensive = _count(
            group,
            group["type"].isin(["Duel", "Interception", "Ball Recovery", "Pressure"]),
        )
        clearances = _count(group, group["type"] == "Clearance")
        interceptions = _count(group, group["type"] == "Interception")

        row: dict = {
            "name": str(player),
            "team": str(primary_team),
            "position": str(primary_position),
            "role": primary_role,
            "minutes": int(mins),
            "mirrored": bool(mirrored),
            "pass_acc": round(100.0 * n_complete / max(n_passes, 1), 1),
            "passes_p90": round(n_passes * per_90, 2),
            "prog_passes_p90": round(prog * per_90, 2),
            "crosses_p90": round(crosses * per_90, 2),
            "key_passes_p90": round(key_passes * per_90, 2),
            "carries_p90": round(carries * per_90, 2),
            "def_actions_p90": round(defensive * per_90, 2),
            "shots_p90": round(shots * per_90, 2),
            "clearances_p90": round(clearances * per_90, 2),
            "interceptions_p90": round(interceptions * per_90, 2),
        }

        # Firmas espaciales: rejilla 4x3 (12 zonas) de origen y destino de pase.
        if len(start_locs):
            h_start, _, _ = np.histogram2d(
                start_locs[:, 0],
                start_locs[:, 1],
                bins=[4, 3],
                range=[[0, 120], [0, 80]],
            )
            h_end, _, _ = np.histogram2d(
                end_locs[:, 0],
                end_locs[:, 1],
                bins=[4, 3],
                range=[[0, 120], [0, 80]],
            )
            z_start = (h_start / max(h_start.sum(), 1)).flatten()
            z_end = (h_end / max(h_end.sum(), 1)).flatten()
        else:
            z_start = np.zeros(12)
            z_end = np.zeros(12)
        for i, v in enumerate(z_start):
            row[f"origin_z{i}"] = round(float(v), 4)
        for i, v in enumerate(z_end):
            row[f"target_z{i}"] = round(float(v), 4)

        rows.append(row)

    profiles = pd.DataFrame(rows).reset_index(drop=True)
    profiles.insert(0, "id", np.arange(len(profiles), dtype=int))
    log(f"Perfiles generados: {len(profiles)} jugadores en {profiles['role'].nunique()} macro-roles")
    return profiles


# ---------------------------------------------------------------------------
# 3. NORMALIZACION INTRA-ROL Y SIMILITUD
# ---------------------------------------------------------------------------
def standardize_by_role(
    profiles: pd.DataFrame,
    stat_cols: list[str] | None = None,
    pattern_cols: list[str] | None = None,
    w_stats: float | None = None,
    w_patterns: float | None = None,
) -> np.ndarray:
    """StandardScaler dentro de cada macro-rol y concatenacion ponderada."""
    stat_cols = STAT_COLS if stat_cols is None else stat_cols
    pattern_cols = PATTERN_COLS if pattern_cols is None else pattern_cols
    w_stats = W_STATS if w_stats is None else w_stats
    w_patterns = W_PATTERNS if w_patterns is None else w_patterns
    features = np.zeros((len(profiles), len(stat_cols) + len(pattern_cols)), dtype=float)
    for role in MACRO_ROLES:
        idx = profiles.index[profiles["role"] == role].tolist()
        if not idx:
            continue
        xs = StandardScaler().fit_transform(profiles.loc[idx, stat_cols].to_numpy(float))
        xp = StandardScaler().fit_transform(profiles.loc[idx, pattern_cols].to_numpy(float))
        features[idx, : len(stat_cols)] = xs * w_stats
        features[idx, len(stat_cols) :] = xp * w_patterns
    return features


def similarity_matrix(profiles: pd.DataFrame, features: np.ndarray) -> np.ndarray:
    """Similitud coseno, enmascarada para que solo compare jugadores del mismo rol."""
    sim = cosine_similarity(features)
    roles = profiles["role"].to_numpy()
    mask = roles[:, None] == roles[None, :]
    return np.where(mask, sim, 0.0)


def compute_bounds(profiles: pd.DataFrame) -> dict:
    """Rangos min/max de los ejes del radar por macro-rol (y global)."""
    def bounds_for(df: pd.DataFrame) -> dict:
        return {
            key: {
                "min": round(float(df[key].min()), 2),
                "max": round(float(df[key].max()), 2),
            }
            for key in STAT_COLS
        }

    return {
        "by_role": {
            role: bounds_for(profiles[profiles["role"] == role])
            for role in MACRO_ROLES
            if (profiles["role"] == role).any()
        },
        "global": bounds_for(profiles),
    }


# ---------------------------------------------------------------------------
# 4. GRAFO k-NN Y LAYOUT
# ---------------------------------------------------------------------------
def build_knn_graph(
    profiles: pd.DataFrame,
    sim: np.ndarray,
    k: int | None = None,
    threshold: float | None = None,
) -> tuple[nx.Graph, list[dict]]:
    k = K_NEIGHBORS if k is None else k
    threshold = SIM_THRESHOLD if threshold is None else threshold
    graph = nx.Graph()
    for _, row in profiles.iterrows():
        graph.add_node(int(row["id"]), **row.to_dict())

    links: list[dict] = []
    seen: set[tuple[int, int]] = set()
    for i in range(len(profiles)):
        candidates = np.argsort(sim[i])[::-1]
        added = 0
        for j in candidates:
            if i == j or sim[i, j] < threshold:
                continue
            pair = (min(i, int(j)), max(i, int(j)))
            if pair in seen:
                continue
            weight = round(float(sim[i, j]), 4)
            graph.add_edge(i, int(j), weight=weight)
            seen.add(pair)
            links.append({"source": pair[0], "target": pair[1], "weight": weight})
            added += 1
            if added >= k:
                break
    log(f"Grafo: {graph.number_of_nodes()} nodos, {graph.number_of_edges()} aristas")
    return graph, links


def compute_layout(graph: nx.Graph, profiles: pd.DataFrame) -> dict[int, tuple[float, float]]:
    """Layout por macro-rol: cada nube se coloca en una zona distinta del lienzo."""
    coords: dict[int, tuple[float, float]] = {}
    roles = [r for r in MACRO_ROLES if (profiles["role"] == r).any()]
    for i, role in enumerate(roles):
        ids = profiles.index[profiles["role"] == role].tolist()
        sub = graph.subgraph(ids)
        if sub.number_of_edges() > 0:
            pos = nx.spring_layout(
                sub, seed=RANDOM_SEED, weight="weight", iterations=120, k=0.5
            )
        else:
            pos = nx.circular_layout(sub)
        col, row = i % 3, i // 3
        ox, oy = (col - 1) * 0.78, (0.5 - row) * 0.78
        for node, (x, y) in pos.items():
            coords[node] = (x * 0.34 + ox, y * 0.34 + oy)

    xs = [p[0] for p in coords.values()]
    ys = [p[1] for p in coords.values()]
    span = max(max(xs) - min(xs), max(ys) - min(ys), 1e-6)
    cx = (max(xs) + min(xs)) / 2
    cy = (max(ys) + min(ys)) / 2
    return {
        n: (round((x - cx) / span * 2, 4), round((y - cy) / span * 2, 4))
        for n, (x, y) in coords.items()
    }


# ---------------------------------------------------------------------------
# 5. EXPORTACION
# ---------------------------------------------------------------------------
def build_payload(
    profiles: pd.DataFrame,
    links: list[dict],
    coords: dict[int, tuple[float, float]],
    matches_used: int,
) -> dict:
    nodes = []
    for _, row in profiles.iterrows():
        node = {
            "id": int(row["id"]),
            "x": coords[int(row["id"])][0],
            "y": coords[int(row["id"])][1],
            "name": str(row["name"]),
            "team": str(row["team"]),
            "position": str(row["position"]),
            "role": str(row["role"]),
            "minutes": int(row["minutes"]),
        }
        for axis in STAT_COLS:
            node[axis] = float(row[axis])
        for col in PATTERN_COLS:
            node[col] = float(row[col])
        node["mirrored"] = bool(row["mirrored"])
        nodes.append(node)

    return {
        "meta": {
            "competition_id": COMPETITION_ID,
            "season_id": SEASON_ID,
            "season": SEASON_LABEL,
            "min_minutes": MIN_MINUTES,
            "matches_used": matches_used,
            "roles": [r for r in MACRO_ROLES if (profiles["role"] == r).any()],
            "role_colors": ROLE_COLORS,
            "axes": AXES,
            "role_axes": {
                role: [
                    {"key": key, "label": next(a["label"] for a in AXES if a["key"] == key)}
                    for key in keys
                ]
                for role, keys in ROLE_AXES.items()
            },
            "weights": {"stats": W_STATS, "patterns": W_PATTERNS},
            "k_neighbors": K_NEIGHBORS,
            "sim_threshold": SIM_THRESHOLD,
            "mirror_roles": sorted(MIRROR_ROLES),
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
        "bounds": compute_bounds(profiles),
        "models": {
            "cosine_baseline": {
                "status": "active",
                "description": "Coseno sobre features estandarizadas intra-rol (stats + firmas espaciales 4x3).",
                "features": {"stats": STAT_COLS, "spatial": PATTERN_COLS},
                "weights": {"stats": W_STATS, "patterns": W_PATTERNS},
                "scope": "intra_role",
            },
            "umap_clustering": {"status": "planned"},
            "graphsage": {"status": "planned"},
            "lightgcn": {"status": "planned"},
        },
        "nodes": nodes,
        "links": links,
    }


def export_json(payload: dict, path: Path = OUTPUT_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    log(f"JSON exportado: {path} ({path.stat().st_size:,} bytes)")


def main() -> None:
    _matches, events, matches_used = load_events()
    profiles = build_player_profiles(events)
    if profiles.empty:
        raise RuntimeError("No hay jugadores que cumplan el filtro de minutos.")
    features = standardize_by_role(profiles)
    sim = similarity_matrix(profiles, features)
    graph, links = build_knn_graph(profiles, sim)
    coords = compute_layout(graph, profiles)
    payload = build_payload(profiles, links, coords, matches_used)
    export_json(payload)
    log("Fase 1 completada.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # pragma: no cover
        print(f"[scouting] ERROR: {exc}", file=sys.stderr)
        raise
