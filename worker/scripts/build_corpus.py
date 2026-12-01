"""Build worker/src/papers.json from _data/publications.yml.

For every publication with an `id` and an `arxiv` field, download the arXiv PDF,
extract the main text (references and appendices dropped), and store it with the
citation metadata. The output is bundled into the Worker at deploy time and is
not committed: it is regenerated from arXiv whenever the paper list changes.

Usage: python worker/scripts/build_corpus.py [--cache DIR]
"""

import argparse
import json
import pathlib
import re
import sys
import time
import urllib.request

import fitz  # PyMuPDF
import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "worker" / "src" / "papers.json"
MAX_CHARS = 90_000  # about 22k tokens; longer bodies are cut at a paragraph boundary

END_HEADINGS = re.compile(
    r"\n\s*(?:\d+\s*|[A-Z]\s+)?(References|REFERENCES|Bibliography|Acknowledg(?:e)?ments?|ACKNOWLEDG(?:E)?MENTS?)\s*\n"
)


def fetch_pdf(arxiv_id, cache):
    path = cache / f"{arxiv_id}.pdf"
    if not path.exists():
        req = urllib.request.Request(f"https://arxiv.org/pdf/{arxiv_id}", headers={"User-Agent": "homepage-corpus-builder"})
        with urllib.request.urlopen(req, timeout=120) as r:
            path.write_bytes(r.read())
        time.sleep(3)  # be polite to arXiv
    return path


def extract_body(pdf_path):
    with fitz.open(pdf_path) as doc:
        text = "\n".join(page.get_text() for page in doc)
    text = text.replace("­", "")
    text = re.sub(r"-\n(?=[a-z])", "", text)          # rejoin hyphenated line breaks
    text = re.sub(r"[ \t]+", " ", text)
    m = None
    for m in END_HEADINGS.finditer(text):
        if m.start() > len(text) * 0.4:                # the references heading, not an early mention
            break
    if m and m.start() > len(text) * 0.4:
        text = text[: m.start()]
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    truncated = False
    if len(text) > MAX_CHARS:
        cut = text.rfind("\n\n", 0, MAX_CHARS)
        text = text[: cut if cut > MAX_CHARS * 0.8 else MAX_CHARS]
        truncated = True
    return text, truncated


def plain(md):
    return re.sub(r"\*\*(.+?)\*\*", r"\1", md or "")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=str(ROOT / "worker" / ".cache"))
    args = ap.parse_args()
    cache = pathlib.Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)

    pubs = yaml.safe_load((ROOT / "_data" / "publications.yml").read_text(encoding="utf-8"))
    papers = {}
    for p in pubs:
        if not p.get("id") or not p.get("arxiv"):
            continue
        text, truncated = extract_body(fetch_pdf(p["arxiv"], cache))
        papers[p["id"]] = {
            "title": p["title"],
            "authors": p["authors"],
            "venue": plain(p.get("venue_full") or p.get("venue")),
            "arxiv": p["arxiv"],
            "text": text,
        }
        note = " (cut to %d chars)" % len(text) if truncated else ""
        print(f"{p['id']:22s} {len(text):7d} chars{note}")
    OUT.write_text(json.dumps(papers, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} with {len(papers)} papers")


if __name__ == "__main__":
    sys.exit(main())
