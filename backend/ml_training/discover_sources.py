"""Query Mendeley v2, Figshare v2, Harvard Dataverse, and Data.gov APIs for real grain storage datasets."""

import httpx


def search_figshare(query: str):
    url = "https://api.figshare.com/v2/articles/search"
    r = httpx.post(url, json={"search_for": query, "page_size": 8}, timeout=20.0)
    print(f"\n[Figshare] {query!r} status={r.status_code}")
    if r.status_code == 200:
        for item in r.json():
            print(f"  - id={item.get('id')} | {item.get('title')} | doi={item.get('doi')}")


def search_dataverse(query: str):
    url = "https://dataverse.harvard.edu/api/search"
    r = httpx.get(url, params={"q": query, "type": "dataset", "per_page": 8}, timeout=20.0)
    print(f"\n[Dataverse] {query!r} status={r.status_code}")
    if r.status_code == 200:
        for item in r.json().get("data", {}).get("items", []):
            print(f"  - {item.get('global_id')} | {item.get('name')}")


def search_mendeley_v2(query: str):
    for base in [
        "https://data.mendeley.com/api/v2/datasets",
        "https://data.mendeley.com/api/datasets",
    ]:
        r = httpx.get(base, params={"search": query, "limit": 5}, timeout=20.0)
        print(f"\n[Mendeley {base}] status={r.status_code}")
        if r.status_code == 200:
            print(r.text[:600])
            break


def search_crossref_mendeley():
    # Crossref indexes Mendeley Data DOIs cleanly!
    r = httpx.get(
        "https://api.crossref.org/works",
        params={"query": "Integrated Modeling of Stored-Grain Insect Dynamics and Infestation Risk in Wheat Silos", "rows": 5},
        timeout=20.0,
    )
    print(f"\n[Crossref] status={r.status_code}")
    if r.status_code == 200:
        for item in r.json().get("message", {}).get("items", []):
            print("  - DOI:", item.get("DOI"), "| Title:", item.get("title"), "| URL:", item.get("URL"))


if __name__ == "__main__":
    search_crossref_mendeley()
    search_mendeley_v2("Integrated Modeling of Stored-Grain Insect Dynamics")
    search_figshare("stored grain moisture temperature")
    search_figshare("grain spoilage CO2")
    search_dataverse("grain storage moisture temperature")
    search_dataverse("stored grain insect")
