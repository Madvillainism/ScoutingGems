import pandas as pd

def load_fbref_csv(path: str) -> pd.DataFrame:
    header_row = 0
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        for idx, line in enumerate(f):
            if "Player" in line and "Squad" in line:
                header_row = idx
                break
    df = pd.read_csv(path, header=header_row)
    df.columns = [str(c).strip() for c in df.columns]
    return df[df["Player"] != "Player"].copy()

df_std = load_fbref_csv("fbref_ch_standard.csv")
df_sht = load_fbref_csv("fbref_ch_shooting.csv")