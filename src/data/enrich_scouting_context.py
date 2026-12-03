import json
import pandas as pd
import numpy as np

# 1. Cargar tu JSON generado en Fase 3
INPUT_JSON = "scouting_graph_data.json"
OUTPUT_JSON = "scouting_graph_data_v2.json"

with open(INPUT_JSON, "r", encoding="utf-8") as f:
    data = json.load(f)

# 2. Cargar tabla standings oficial de Fjelstul (GitHub raw)
STANDINGS_URL = "https://raw.githubusercontent.com/jfjelstul/englishfootball/master/data-csv/standings.csv"
standings = pd.read_csv(STANDINGS_URL)

# Filtrar temporada 2015-2016 en Premier League (tier 1) y Championship (tier 2)
s_1516 = standings[
    (standings["season"].astype(str).isin(["2015", "2015-2016"])) &
    (standings["tier"].isin([1, 2]))
].copy()

# Calcular métricas de contexto por equipo
s_1516["ppg"] = s_1516["points"] / s_1516["played"]
s_1516["gd_per_90"] = s_1516["goal_difference"] / s_1516["played"]

# Índice compuesto de fortaleza de equipo (70% PPG normalizado + 30% GD/90 normalizado dentro de su tier)
ppg_norm = s_1516.groupby("tier")["ppg"].transform(
    lambda x: (x - x.min()) / (x.max() - x.min())
)
gd_norm = s_1516.groupby("tier")["gd_per_90"].transform(
    lambda x: (x - x.min()) / (x.max() - x.min())
)

s_1516["team_strength_index"] = (0.70 * ppg_norm + 0.30 * gd_norm).round(3)
# Mapeo de nombres StatsBomb -> Fjelstul
NAME_MAP = {
    "AFC Bournemouth": "Bournemouth",
    "Leicester City": "Leicester City",
    "Manchester United": "Manchester United",
    "Manchester City": "Manchester City",
    "Tottenham Hotspur": "Tottenham Hotspur",
    "West Ham United": "West Ham United",
    "West Bromwich Albion": "West Bromwich Albion",
    "Stoke City": "Stoke City",
    "Swansea City": "Swansea City",
    "Norwich City": "Norwich City",
    "Newcastle United": "Newcastle United",
    "Crystal Palace": "Crystal Palace",
    "Aston Villa": "Aston Villa",
    "Sunderland": "Sunderland",
    "Watford": "Watford",
    "Everton": "Everton",
    "Chelsea": "Chelsea",
    "Arsenal": "Arsenal",
    "Liverpool": "Liverpool",
    "Southampton": "Southampton",
}

def infer_status(row):
    if row["tier"] == 1:
        if row["position"] == 1: return "Champion"
        if row["position"] <= 4: return "UCL Qualification"
        if row["position"] <= 6: return "UEL Qualification"
        if row["position"] >= 18: return "Relegated to Championship"
        return "Mid-Table"
    else:
        if row["position"] <= 2: return "Promoted to Premier League"
        if row["position"] <= 6: return "Promotion Playoffs"
        if row["position"] >= 22: return "Relegated to League One"
        return "Championship Mid-Table"

# 3. Construir meta.leagues y meta.team_context
data["meta"]["leagues"] = {
    "ENG-PL": {"name": "Premier League", "tier": 1, "elo_weight": 1.00},
    "ENG-CH": {"name": "EFL Championship", "tier": 2, "elo_weight": 0.78},
    "ESP-LL2": {"name": "LaLiga Hypermotion", "tier": 2, "elo_weight": 0.76}
}

team_context = {}
for _, row in s_1516.iterrows():
    league_id = "ENG-PL" if row["tier"] == 1 else "ENG-CH"
    team_context[row["team_name"]] = {
        "league_id": league_id,
        "tier": int(row["tier"]),
        "rank": int(row["position"]),
        "ppg": round(float(row["ppg"]), 2),
        "gd_per_90": round(float(row["gd_per_90"]), 2),
        "team_strength_index": float(row["team_strength_index"]),
        "status": infer_status(row)
    }

# Asegurar que los nombres exactos de StatsBomb estén indexados en team_context
for sb_name, fj_name in NAME_MAP.items():
    if fj_name in team_context and sb_name not in team_context:
        team_context[sb_name] = team_context[fj_name].copy()

data["meta"]["team_context"] = team_context

# 4. Inyectar contexto y puntuación ajustada por dificultad en cada jugador
for node in data["nodes"]:
    team = node.get("team", "")
    ctx = team_context.get(team, {
        "league_id": "ENG-PL",
        "tier": 1,
        "rank": 10,
        "ppg": 1.30,
        "gd_per_90": 0.0,
        "team_strength_index": 0.50,
        "status": "Mid-Table"
    })
    node["league_id"] = ctx["league_id"]
    node["team_strength_index"] = ctx["team_strength_index"]

    # Calcular promedio normalizado de sus métricas de rol para ponderar por contexto competitivo
    role = node["role"]
    axes = data["meta"]["role_axes"].get(role, [])
    role_bounds = data["bounds"]["by_role"].get(role, {})
    norm_vals = []
    for ax in axes:
        ax_key = ax["key"] if isinstance(ax, dict) else ax
        val = node.get(ax_key, 0.0)
        b = role_bounds.get(ax_key, {"min": 0.0, "max": 1.0})
        denom = (b["max"] - b["min"]) or 1.0
        norm_vals.append(np.clip((val - b["min"]) / denom, 0.0, 1.0))

    raw_role_score = float(np.mean(norm_vals)) if norm_vals else 0.5
    # Factor de ajuste: producir alto volumen en equipos débiles (TSI bajo) recibe bonificación de mérito
    difficulty_multiplier = 1.0 + 0.25 * (0.5 - ctx["team_strength_index"])
    tier_weight = data["meta"]["leagues"][ctx["league_id"]]["elo_weight"]
    node["context_adjusted_score"] = round(float(np.clip(raw_role_score * difficulty_multiplier * tier_weight, 0.0, 1.0)), 3)

with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print(f"Exportado {OUTPUT_JSON} con {len(data['nodes'])} jugadores y {len(team_context)} clubes contextualizados.")