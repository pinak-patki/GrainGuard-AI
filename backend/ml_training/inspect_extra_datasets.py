"""Inspect Figshare 30265084 (stored maize fungi/moisture), 16619729, and 31048804 metadata."""

from pathlib import Path
import httpx
import pandas as pd

for fid in [30265084, 16619729, 31048804]:
    r = httpx.get(f"https://api.figshare.com/v2/articles/{fid}", timeout=20.0)
    if r.status_code == 200:
        d = r.json()
        print(f"\n=== [{fid}] {d.get('title')} ===")
        print("  DOI:", d.get("doi"), "| License:", (d.get("license") or {}).get("name"))
        desc = (d.get("description") or "").replace("\n", " ")[:400]
        print("  Desc:", desc)
        for f in d.get("files", []):
            print(f"  file: {f.get('name')} ({f.get('size')} bytes) -> {f.get('download_url')}")

# Download 30265084 files if small tabular
ds_302 = Path(__file__).parent / "datasets" / "figshare_30265084_maize_fungi"
ds_302.mkdir(parents=True, exist_ok=True)
r302 = httpx.get("https://api.figshare.com/v2/articles/30265084", timeout=20.0)
if r302.status_code == 200:
    for f in r302.json().get("files", []):
        name = f.get("name", "")
        if name.lower().endswith((".csv", ".xlsx", ".xls")):
            dest = ds_302 / name
            if not dest.exists():
                dest.write_bytes(httpx.get(f["download_url"], timeout=30.0, follow_redirects=True).content)
            print(f"\n--- Inspecting {name} ---")
            if name.lower().endswith(".csv"):
                df = pd.read_csv(dest)
                print(df.shape, list(df.columns))
                print(df.head(5).to_string())
            else:
                xl = pd.ExcelFile(dest)
                print("Sheets:", xl.sheet_names)
                for sh in xl.sheet_names[:3]:
                    df = xl.parse(sh)
                    print(f"  Sheet {sh}: shape={df.shape}, cols={list(df.columns)}")
                    print(df.head(4).to_string())
