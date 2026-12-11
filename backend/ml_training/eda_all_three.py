"""Inspect Dataset B (USDA 31048804 silo aeration/weevil) and Dataset C (Figshare 30265084 maize fungi)."""

from pathlib import Path
import httpx
import pandas as pd

DS_DIR = Path(__file__).parent / "datasets"

# 1. Inspect 30265084 (Data.xlsx) completely
xl_path = DS_DIR / "figshare_30265084_maize_fungi" / "Data.xlsx"
for sheet in ["Incidencia_camara_humeda", "Incidencia_90_dias", "Aflatoxinas"]:
    df = pd.read_excel(xl_path, sheet_name=sheet)
    print(f"\n=== 30265084 :: {sheet} (rows={len(df)}) ===")
    print("Unique Producto:", df["Producto"].unique().tolist())
    print(df.groupby(["Humedad_(%)"])[df.columns[-1]].describe().to_string())

# 2. Download 2 additional climate sites from 31048804 so we can split across independent sites/years
r = httpx.get("https://api.figshare.com/v2/articles/31048804", timeout=20.0).json()
aeration_dir = DS_DIR / "usda_31048804_aeration"
for target_name in ["IR_Mashhad_Density.csv", "LE_RaficHariri_Density.csv", "SA_Nejran_Density.csv"]:
    dest = aeration_dir / target_name
    if not dest.exists():
        for f in r["files"]:
            if f["name"] == target_name:
                dest.write_bytes(httpx.get(f["download_url"], timeout=30.0, follow_redirects=True).content)
                print(f"Downloaded {target_name}")

# Inspect EG_Cairo_Density melted structure
df_cairo = pd.read_csv(aeration_dir / "EG_Cairo_Density.csv")
print("\n=== 31048804 :: EG_Cairo_Density ===")
print("Years:", sorted(df_cairo["Year"].unique().tolist()))
print("Cols sample:", list(df_cairo.columns[:10]))
print(df_cairo[["Name", "Year", "DayofYear", "M_7 T_15C RW_Adult (/bushel)", "M_7 T_15C GrainTemp (C)"]].describe().to_string())
