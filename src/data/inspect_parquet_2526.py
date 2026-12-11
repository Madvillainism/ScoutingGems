import pandas as pd

PATH = "England_Premier_League_2025-2026.parquet"
df = pd.read_parquet(PATH)

print(f"Filas (eventos): {len(df):,} | Columnas ({len(df.columns)}):")
print(list(df.columns))

print("\n--- Muestra de tipos de datos y nulos ---")
print(df.dtypes)

# Detectar columnas de coordenadas
coord_cols = [c for c in df.columns if any(k in c.lower() for k in ["x", "y", "loc", "coord"])]
print("\n--- Columnas espaciales detectadas ---")
for c in coord_cols:
    if pd.api.types.is_numeric_dtype(df[c]):
        print(f"  {c:20s} -> min: {df[c].min():.2f} | max: {df[c].max():.2f}")

# Detectar columnas de jugador, equipo, partido y tipo de evento
for candidate in ["type", "event_type", "type_name", "player", "player_name", "team", "team_name", "match_id", "game_id"]:
    if candidate in df.columns:
        print(f"\nTop valores de '{candidate}' (únicos: {df[candidate].nunique()}):")
        print(df[candidate].value_counts().head(8))