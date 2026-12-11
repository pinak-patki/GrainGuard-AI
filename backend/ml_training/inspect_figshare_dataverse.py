"""Inspect file lists & metadata of promising USDA/Figshare and Dataverse datasets."""

import httpx

FIGSHARE_IDS = [28264451, 31048804, 29072579, 34685967, 31284766]

for fid in FIGSHARE_IDS:
    r = httpx.get(f"https://api.figshare.com/v2/articles/{fid}", timeout=20.0)
    if r.status_code == 200:
        d = r.json()
        print(f"\n[Figshare {fid}] {d.get('title')}")
        print("  DOI:", d.get("doi"), "| License:", (d.get("license") or {}).get("name"))
        for f in d.get("files", []):
            print(f"    file: {f.get('name')} ({f.get('size')} bytes) -> {f.get('download_url')}")

for query in ["hermetic grain storage", "stored wheat Aspergillus moisture", "grain silo temperature humidity"]:
    r = httpx.post("https://api.figshare.com/v2/articles/search", json={"search_for": query, "page_size": 6}, timeout=20.0)
    print(f"\n[Figshare search] {query!r}")
    if r.status_code == 200:
        for item in r.json():
            print(f"  - id={item.get('id')} | {item.get('title')} | doi={item.get('doi')}")

# Check Harvard Dataverse doi:10.7910/DVN/31KT36
r_dv = httpx.get("https://dataverse.harvard.edu/api/datasets/:persistentId/?persistentId=doi:10.7910/DVN/31KT36", timeout=20.0)
print("\n[Dataverse DVN/31KT36] status=", r_dv.status_code)
if r_dv.status_code == 200:
    files = r_dv.json().get("data", {}).get("latestVersion", {}).get("files", [])
    for f in files:
        df = f.get("dataFile", {})
        print(f"  file: {df.get('filename')} ({df.get('filesize')} bytes) id={df.get('id')}")
