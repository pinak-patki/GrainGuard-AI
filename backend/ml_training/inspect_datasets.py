"""Search and inspect real open grain-storage datasets from Mendeley, Zenodo, and GitHub."""

import json
from pathlib import Path
import httpx

OUT_DIR = Path(__file__).parent / "datasets"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def search_mendeley(query: str, limit: int = 8):
    url = "https://data.mendeley.com/public-api/datasets"
    r = httpx.get(url, params={"search": query, "limit": limit}, timeout=20.0, follow_redirects=True)
    print(f"\n[Mendeley] query={query!r} status={r.status_code}")
    if r.status_code == 200:
        data = r.json()
        results = data.get("results", data) if isinstance(data, dict) else data
        for item in results[:limit]:
            ds_id = item.get("id")
            name = item.get("name")
            files = [f.get("filename") for f in item.get("files", [])]
            print(f"  - id={ds_id} | {name} | files={files[:6]}")


def search_zenodo(query: str, limit: int = 8):
    url = "https://zenodo.org/api/records"
    r = httpx.get(url, params={"q": query, "size": limit, "type": "dataset"}, timeout=20.0, follow_redirects=True)
    print(f"\n[Zenodo] query={query!r} status={r.status_code}")
    if r.status_code == 200:
        hits = r.json().get("hits", {}).get("hits", [])
        for h in hits:
            meta = h.get("metadata", {})
            files = [f.get("key") for f in h.get("files", [])]
            print(f"  - id={h.get('id')} | {meta.get('title')} | files={files[:6]}")


def inspect_github_aiot():
    url = "https://raw.githubusercontent.com/shivamsingha/aiot-food-storage/main/datasets/Dataset.csv"
    r = httpx.get(url, timeout=20.0, follow_redirects=True)
    print(f"\n[GitHub aiot-food-storage] status={r.status_code}, bytes={len(r.content)}")
    if r.status_code == 200:
        lines = r.text.splitlines()
        print("  Header & sample:", lines[:5])
        print("  Total lines:", len(lines))


if __name__ == "__main__":
    for q in [
        "Integrated Modeling of Stored-Grain Insect Dynamics",
        "grain storage moisture temperature",
        "grain spoilage CO2",
    ]:
        try:
            search_mendeley(q, limit=5)
        except Exception as exc:
            print("Mendeley err:", exc)

    for q in [
        "stored grain temperature moisture",
        "wheat silo moisture insect",
    ]:
        try:
            search_zenodo(q, limit=5)
        except Exception as exc:
            print("Zenodo err:", exc)

    try:
        inspect_github_aiot()
    except Exception as exc:
        print("GitHub err:", exc)
