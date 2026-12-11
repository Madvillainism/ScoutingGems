import pandas as pd
df = pd.read_parquet("England_Premier_League_2025-2026.parquet", columns=["pv_play_type", "pv_primary_player_detailed_position", "pv_league_name"])
print("Liga:", df["pv_league_name"].unique())
print("\nTipos de jugada (pv_play_type):\n", df["pv_play_type"].value_counts().head(20))
print("\nPosiciones (pv_primary_player_detailed_position):\n", df["pv_primary_player_detailed_position"].value_counts())