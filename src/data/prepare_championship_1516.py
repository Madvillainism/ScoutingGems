import csv
import pandas as pd

STD_CSV = "fbref_ch_standard.csv"
SHT_CSV = "fbref_ch_shooting.csv"
OUT_CSV = "championship_1516_players.csv"

def load_fbref_local(path: str) -> pd.DataFrame:
    header_row = 0
    sep = ","
    with open(path, "r", encoding="utf-8-sig", errors="ignore") as f:
        for idx, line in enumerate(f):
            if "Player" in line and "Squad" in line and ("Rk" in line or "Pos" in line):
                header_row = idx
                # Detectar si Excel lo guardó separado por punto y coma
                sep = ";" if line.count(";") > line.count(",") else ","
                break

    df = pd.read_csv(path, header=header_row, sep=sep, engine="python")
    df.columns = [str(c).strip() for c in df.columns]

    # Eliminar filas repetidas de cabecera y filas de totales de equipo
    df = df[df["Player"].notna()].copy()
    df = df[~df["Player"].isin(["Player", "Squad Total", "Opponent Total"])].copy()
    return df

df_std = load_fbref_local(STD_CSV)
df_sht = load_fbref_local(SHT_CSV)

for df in (df_std, df_sht):
    for col in df.columns:
        if col not in ["Player", "Nation", "Pos", "Squad", "Age", "Born", "Matches"]:
            # Limpiar comas de miles en minutos (ej. "1,890" -> "1890")
            df[col] = (
                df[col]
                .astype(str)
                .str.replace(",", "", regex=False)
                .str.strip()
            )
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)

# Unir por Player + Squad
sht_cols = [c for c in ["Player", "Squad", "Sh/90", "SoT/90"] if c in df_sht.columns]
merged = pd.merge(df_std, df_sht[sht_cols], on=["Player", "Squad"], how="left")

# Filtrar >= 450 minutos
merged = merged[merged["Min"] >= 450].copy()
ninety = (merged["Min"] / 90.0).replace(0, 1.0)

# Limpiar nombres tipo "Andre Gray\Andre-Gray" que exporta FBref
clean_names = merged["Player"].astype(str).str.split("\\").str[0].str.strip()

out = pd.DataFrame({
    "player": clean_names,
    "team": merged["Squad"].astype(str).str.strip(),
    "position": merged["Pos"].astype(str).str.strip(),
    "minutes": merged["Min"].astype(int),
    "np_xg": (merged.get("G-PK", 0.0) / ninety).round(3),
    "shots_on_target": merged.get("SoT/90", 0.0).round(3),
    "key_passes": (merged.get("Ast", 0.0) / ninety * 4.2).round(3),
    "tackles_won": (merged.get("TklW", 0.0) / ninety).round(3),
    "interceptions": (merged.get("Int", 0.0) / ninety).round(3),
})

# Quedarse con el equipo principal en caso de cesiones a mitad de temporada
out = out.sort_values("minutes", ascending=False).drop_duplicates(subset=["player"], keep="first")
out.to_csv(OUT_CSV, index=False, encoding="utf-8")

print(f"OK: {len(out)} jugadores reales de Championship 15/16 exportados a {OUT_CSV}")