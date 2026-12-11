"""Download and inspect real CC0 USDA Agricultural Data Commons grain-storage CSVs."""

from pathlib import Path
import httpx
import pandas as pd

DS_DIR = Path(__file__).parent / "datasets"
DS_DIR.mkdir(parents=True, exist_ok=True)


def fetch_article(fid: int, out_subdir: str):
    r = httpx.get(f"https://api.figshare.com/v2/articles/{fid}", timeout=20.0)
    r.raise_for_status()
    d = r.json()
    target_dir = DS_DIR / out_subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n=== [{fid}] {d.get('title')} (DOI: {d.get('doi')}) ===")
    for f in d.get("files", []):
        name = f.get("name", "")
        if not name.lower().endswith((".csv", ".txt", ".xlsx")):
            continue
        if "Density" in name and name != "EG_Cairo_Density.csv":
            continue
        dest = target_dir / name
        if not dest.exists():
            resp = httpx.get(f["download_url"], timeout=30.0, follow_redirects=True)
            resp.raise_for_status()
            dest.write_bytes(resp.content)
        print(f"\n--- File: {dest.name} ({dest.stat().st_size} bytes) ---")
        if dest.suffix.lower() == ".csv":
            df = pd.read_csv(dest)
            print("  Shape:", df.shape)
            print("  Columns:", list(df.columns))
            print("  Dtypes:", df.dtypes.to_dict())
            print("  Nulls:", df.isna().sum().to_dict())
            print("  Duplicates:", int(df.duplicated().sum()))
            print(df.head(5).to_string())


if __name__ == "__main__":
    fetch_article(28264451, "usda_28264451_microclimate")
    fetch_article(31048804, "usda_31048804_aeration")
    # Also search for any USDA stored-product CO2 / fungal / hermetic datasets
    for q in ["USDA.ADC stored grain", "Sitophilus Aspergillus temperature moisture"]:
        r = httpx.post("https://api.figshare.com/v2/articles/search", json={"search_for": q, "page_size": 5}, timeout=20.0)
        print(f"\n[Search {q!r}]")
        for item in r.json():
            print("  -", item.get("id"), item.get("title"), item.get("doi"))
