"""Detailed EDA on USDA 28264451 and search for additional grain-CO2/fungal datasets."""

from pathlib import Path
import httpx
import pandas as pd

DS_282 = Path(__file__).parent / "datasets" / "usda_28264451_microclimate"
df_ab = pd.read_csv(DS_282 / "abiotic_conditions_microclimate_MS_ponce_etal_agdata_commons.csv")
df_mc = pd.read_csv(DS_282 / "grain_moisture_ponce_etal_microclimate.csv")
df_pr = pd.read_csv(DS_282 / "progeny_production_ponce_etal_microclimate_agdata_commons.csv")
df_fr = pd.read_csv(DS_282 / "frass_ponce_etal_microclimate_agdata_commons.csv")

print("=== 28264451 Treatments ===")
print("abiotic treatments:", df_ab["treatment"].value_counts().to_dict())
print("periods:", df_ab["period"].value_counts().to_dict())
print("reps:", sorted(df_ab["rep"].unique().tolist()))
print("\nabiotic summary by treatment:")
print(df_ab.groupby("treatment")[["temp", "rh", "tempsd", "rhsd"]].describe().to_string())

print("\ngrain_moisture table:")
print(df_mc.to_string())
print("\nprogeny table:")
print(df_pr.to_string())
print("\nfrass table:")
print(df_fr.to_string())

# Also search Figshare for Aspergillus / aflatoxin / mycotoxin / grain respiration / CO2
for q in ["Aspergillus flavus moisture temperature", "grain respiration CO2", "stored maize aflatoxin moisture"]:
    r = httpx.post("https://api.figshare.com/v2/articles/search", json={"search_for": q, "page_size": 5}, timeout=20.0)
    print(f"\n[Figshare {q!r}]")
    if r.status_code == 200:
        for item in r.json():
            print("  -", item.get("id"), item.get("title"), item.get("doi"))
