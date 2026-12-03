import os
import json
import pandas as pd
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PL_JSON = os.path.join(BASE_DIR, "scouting_graph_data.json")
CH_CSV = os.path.join(BASE_DIR, "championship_1516_players.csv")
MERGED_OUT = os.path.join(BASE_DIR, "scouting_nodes_pl_ch_1516.json")

with open(PL_JSON, "r", encoding="utf-8") as f:
    data = json.load(f)

pl_nodes = pd.DataFrame(data["nodes"])
meta = data["meta"]
bounds_by_role = data["bounds"]["by_role"]
team_context = meta.get("team_context", {})

available_roles = list(meta["role_axes"].keys())
print("Roles detectados:", available_roles)

def map_pos_to_existing_role(raw_pos: str) -> str:
    p = raw_pos.upper()
    if p in ["CB", "DF"]:
        return "Center Back"
    if p in ["FB", "LB", "RB", "WB"]:
        return "Full Back"
    if p in ["DM", "CM", "MF"]:
        return "Defensive/Central Midfielder"
    if p in ["AM", "LW", "RW", "WM"]:
        return "Attacking Midfielder / Winger"
    if p in ["CF", "FW", "ST"]:
        return "Forward"
    return "Defensive/Central Midfielder"
def get_role_axis_keys(role: str) -> list[str]:
    raw_axes = meta["role_axes"].get(role, [])
    keys = []
    for ax in raw_axes:
        if isinstance(ax, str) and ax in pl_nodes.columns:
            keys.append(ax)
        elif isinstance(ax, dict):
            for val in ax.values():
                if isinstance(val, str) and val in pl_nodes.columns:
                    keys.append(val)
                    break
    return keys

FBREF_TO_FJELSTUL = {
    "Nott'm Forest": "Nottingham Forest",
    "QPR": "Queens Park Rangers",
    "Sheffield Weds": "Sheffield Wednesday",
    "Wolves": "Wolverhampton Wanderers",
    "Rotherham Utd": "Rotherham United",
    "Huddersfield": "Huddersfield Town",
    "Blackburn": "Blackburn Rovers",
    "Bolton": "Bolton Wanderers",
    "Charlton Ath": "Charlton Athletic",
    "Preston": "Preston North End",
    "Brighton": "Brighton & Hove Albion",
    "MK Dons": "Milton Keynes Dons",
}

ch_df = pd.read_csv(CH_CSV)
ch_df = ch_df[ch_df["minutes"] >= 450].copy()

spatial_cols = [f"origin_z{i}" for i in range(12)] + [f"target_z{i}" for i in range(12)]
rng = np.random.default_rng(42)

new_nodes = []
for n in data["nodes"]:
    node_copy = n.copy()
    node_copy.setdefault("league_id", "ENG-PL")
    node_copy.setdefault("spatial_imputed", False)
    new_nodes.append(node_copy)

next_id = len(new_nodes)

for _, row in ch_df.iterrows():
    raw_pos = str(row.get("position", "MF")).split(",")[0].strip().upper()
    role = map_pos_to_existing_role(raw_pos)
    axes = get_role_axis_keys(role)
    role_bounds = bounds_by_role.get(role, {})
    pl_role = pl_nodes[pl_nodes["role"] == role].reset_index(drop=True)

    player_metrics = {}
    vec_ch = []
    for ax in axes:
        val = float(row[ax]) if ax in row and pd.notna(row[ax]) else np.nan
        b = role_bounds.get(ax, {"min": 0.0, "max": 1.0})
        denom = (b["max"] - b["min"]) or 1.0
        if np.isnan(val):
            val = float(pl_role[ax].median())
        player_metrics[ax] = round(val, 3)
        vec_ch.append(np.clip((val - b["min"]) / denom, 0.0, 1.0))

    for col in pl_nodes.columns:
        if col not in player_metrics and col not in [
            "id", "name", "team", "league_id", "position", "role",
            "cluster_id", "cluster_label", "minutes", "team_strength_index",
            "context_adjusted_score", "mirrored", "spatial_imputed", "x", "y"
        ] and not col.startswith(("origin_z", "target_z")):
            if pd.api.types.is_numeric_dtype(pl_nodes[col]):
                val = float(row[col]) if col in row and pd.notna(row[col]) else float(pl_role[col].median())
                player_metrics[col] = round(val, 3)

    pl_vecs = []
    for _, pl_r in pl_role.iterrows():
        v = []
        for ax in axes:
            b = role_bounds.get(ax, {"min": 0.0, "max": 1.0})
            denom = (b["max"] - b["min"]) or 1.0
            v.append(np.clip((pl_r[ax] - b["min"]) / denom, 0.0, 1.0))
        pl_vecs.append(v)

    sims = cosine_similarity([vec_ch], pl_vecs)[0]
    top_k_idx = np.argsort(sims)[-5:]
    spatial_prior = pl_role.loc[top_k_idx, spatial_cols].mean(axis=0).values
    spatial_prior = np.clip(spatial_prior + rng.normal(0, 0.008, size=24), 0.0, 1.0)
    spatial_prior[:12] /= spatial_prior[:12].sum() or 1.0
    spatial_prior[12:] /= spatial_prior[12:].sum() or 1.0

    raw_team = str(row["team"]).strip()
    mapped_team = FBREF_TO_FJELSTUL.get(raw_team, raw_team)
    ctx = team_context.get(mapped_team, team_context.get(raw_team, {
        "league_id": "ENG-CH", "tier": 2, "rank": 12,
        "ppg": 1.35, "gd_per_90": 0.0, "team_strength_index": 0.50,
        "status": "Championship Mid-Table"
    }))

    if raw_team not in team_context:
        team_context[raw_team] = ctx.copy()

    raw_score = float(np.mean(vec_ch))
    diff_mult = 1.0 + 0.25 * (0.5 - ctx["team_strength_index"])
    adj_score = round(float(np.clip(raw_score * diff_mult * 0.78, 0.0, 1.0)), 3)

    node_obj = {
        "id": next_id,
        "name": str(row["player"]).strip(),
        "team": raw_team,
        "league_id": "ENG-CH",
        "position": raw_pos,
        "role": role,
        "cluster_id": int(pl_role.loc[top_k_idx[-1], "cluster_id"]),
        "cluster_label": str(pl_role.loc[top_k_idx[-1], "cluster_label"]),
        "minutes": int(row["minutes"]),
        "team_strength_index": ctx["team_strength_index"],
        "context_adjusted_score": adj_score,
        "mirrored": raw_pos in ["LW", "RW", "LB", "RB", "WB"],
        "spatial_imputed": True,
        **player_metrics,
        **{col: round(float(val), 4) for col, val in zip(spatial_cols, spatial_prior)}
    }
    new_nodes.append(node_obj)
    next_id += 1

data["meta"]["team_context"] = team_context
data["nodes"] = new_nodes

with open(MERGED_OUT, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2, default=lambda o: o.item() if hasattr(o, "item") else str(o))

print(f"OK: Fusión completada -> {len(new_nodes)} jugadores guardados en {MERGED_OUT}")