"""Refresh paper pages from _data/publications.yml.

For every entry with an `id` and an `arxiv` field this fetches the abstract (arXiv), citation
counts (Semantic Scholar) and builds a BibTeX record from the entry's own venue fields, writes them
to _data/paper_meta.json, and creates the page stub _papers/<id>.md that renders the paper page.
Run it after adding a paper, or now and then to refresh citation counts:

    python scripts/update_papers.py
"""

import datetime
import json
import pathlib
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
UA = {"User-Agent": "homepage-paper-pages/1.0"}


def get(url, data=None, headers=None, tries=6):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and attempt < tries - 1:
                time.sleep(10 * (attempt + 1))
                continue
            raise


def arxiv_abstracts(ids):
    ns = {"a": "http://www.w3.org/2005/Atom"}
    xml = get("http://export.arxiv.org/api/query?" + urllib.parse.urlencode({"id_list": ",".join(ids), "max_results": len(ids)}))
    out = {}
    for e in ET.fromstring(xml).findall("a:entry", ns):
        aid = re.sub(r"v\d+$", "", e.find("a:id", ns).text.rsplit("/", 1)[-1])
        out[aid] = " ".join(e.find("a:summary", ns).text.split())
    return out


def semantic_scholar(ids):
    body = json.dumps({"ids": [f"ARXIV:{i}" for i in ids]}).encode()
    raw = get("https://api.semanticscholar.org/graph/v1/paper/batch?fields=citationCount,influentialCitationCount",
              data=body, headers={"Content-Type": "application/json"})
    return {i: (rec or {}) for i, rec in zip(ids, json.loads(raw))}


JOURNALS = ("Transactions", "Journal")


def bibtex(p):
    """BibTeX from the entry's own fields: conference, journal or arXiv preprint."""
    surname = re.sub(r"\W", "", p["authors"].split(",")[0].split()[-1]).lower()
    venue = re.sub(r"\*\*", "", p.get("venue_full") or p.get("venue", ""))
    year_m = re.search(r"(19|20)\d\d", venue) or re.search(r"(19|20)\d\d", p.get("venue", ""))
    year = year_m.group(0) if year_m else "20" + p["arxiv"][:2]
    word = re.sub(r"\W", "", p["title"].split()[0]).lower()
    authors = " and ".join(a.strip().rstrip("*") for a in p["authors"].split(","))
    fields = [("title", "{" + p["title"] + "}"), ("author", authors)]
    name = re.sub(r"\s*\([^)]*\)", "", venue).strip(" ,")
    name = re.sub(r",?\s*(19|20)\d\d$", "", name).strip(" ,")
    if p.get("kind") == "preprint" or venue.lower().startswith("arxiv"):
        kind, fields = "misc", fields + [("eprint", p["arxiv"]), ("archivePrefix", "arXiv")]
    elif any(w in venue for w in JOURNALS):
        kind, fields = "article", fields + [("journal", name)]
    else:
        kind, fields = "inproceedings", fields + [("booktitle", name)]
    fields.append(("year", year))
    if kind != "misc":
        fields.append(("url", "https://arxiv.org/abs/" + p["arxiv"]))
    width = max(len(k) for k, _ in fields)
    body = ",\n".join(f"  {k.ljust(width)} = {{{v}}}" for k, v in fields)
    return f"@{kind}{{{surname}{year}{word},\n{body}\n}}"


def main():
    pubs = yaml.safe_load((ROOT / "_data" / "publications.yml").read_text(encoding="utf-8"))
    papers = [p for p in pubs if p.get("id") and p.get("arxiv")]
    ids = [p["arxiv"] for p in papers]
    abstracts = arxiv_abstracts(ids)
    old_path = ROOT / "_data" / "paper_meta.json"
    old = json.loads(old_path.read_text(encoding="utf-8"))["papers"] if old_path.exists() else {}
    try:
        s2 = semantic_scholar(ids)
    except Exception as e:  # rate limited or offline: keep the previous counts
        print(f"Semantic Scholar unavailable ({e}); keeping previous citation counts")
        s2 = {}
    meta, stubs = {}, ROOT / "_papers"
    stubs.mkdir(exist_ok=True)
    for p in papers:
        rec = s2.get(p["arxiv"], {})
        meta[p["id"]] = {
            "abstract": abstracts.get(p["arxiv"], ""),
            "citations": rec.get("citationCount", old.get(p["id"], {}).get("citations")),
            "influential": rec.get("influentialCitationCount", old.get(p["id"], {}).get("influential")),
            "bibtex": bibtex(p),
        }
        stub = stubs / f"{p['id']}.md"
        content = f'---\npaper: {p["id"]}\ntitle: "{p["title"]}"\n---\n'
        if not stub.exists() or stub.read_text(encoding="utf-8") != content:
            stub.write_text(content, encoding="utf-8", newline="\n")
        print(f"{p['id']:22s} cites={meta[p['id']]['citations']!s:>4}")
    known = {p["id"] for p in papers}
    for stale in stubs.glob("*.md"):
        if stale.stem not in known:
            stale.unlink()
    doc = {"updated": datetime.date.today().isoformat(), "papers": meta}
    (ROOT / "_data" / "paper_meta.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote _data/paper_meta.json and {len(papers)} page stubs")


if __name__ == "__main__":
    main()
