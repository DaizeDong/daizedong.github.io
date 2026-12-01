"""Paper-chat bridge: answers website questions on this machine through llmcall.

The Worker (worker/src/index.ts) queues each visitor question as a ready-made prompt. This
process long-polls the Worker for jobs, answers them with llmcall's tool-less text mode
(cc, then claude; no tools, no settings, no CLAUDE.md), scrubs private details from the answer
and posts it back. It only makes outbound HTTPS requests; nothing listens on this machine.

Environment:
  BRIDGE_TOKEN     shared secret with the Worker (required)
  PAPER_CHAT_URL   Worker base URL (default below)
  BRIDGE_WORKERS   parallel answer slots (default 2)

Run: python bridge.py   (inject BRIDGE_TOKEN with credvault exec; see worker/README.md)
"""

import getpass
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request

from llmcall import call

URL = os.environ.get("PAPER_CHAT_URL", "https://daize-paper-chat.trxabe9a453.workers.dev").rstrip("/")
TOKEN = os.environ.get("BRIDGE_TOKEN", "").strip()
SLOTS = max(1, int(os.environ.get("BRIDGE_WORKERS", "2")))
UA = "Mozilla/5.0 (paper-chat-bridge)"
PUBLIC_EMAILS = {"dzdong2019@gmail.com"}   # shown on the homepage already

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
WIN_HOME = re.compile(r"[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s]+", re.I)
NIX_HOME = re.compile(r"/(?:home|Users)/[^/\s]+")


def scrub(text: str) -> str:
    """Remove anything private the client may have attached as context (account email, local paths)."""
    text = EMAIL.sub(lambda m: m.group(0) if m.group(0).lower() in PUBLIC_EMAILS else "[email removed]", text)
    text = WIN_HOME.sub("[path removed]", text)
    text = NIX_HOME.sub("[path removed]", text)
    user = getpass.getuser()
    if len(user) >= 3:
        text = re.sub(re.escape(user), "[name removed]", text, flags=re.I)
    return text.strip()


def post(path: str, payload=None, timeout: float = 40):
    data = json.dumps(payload).encode() if payload is not None else b""
    req = urllib.request.Request(URL + path, data=data, method="POST", headers={
        "Authorization": "Bearer " + TOKEN, "Content-Type": "application/json", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
        return r.status, (json.loads(body) if body else None)


def answer(job: dict) -> dict:
    started = time.time()
    r = call(job["prompt"], chain=["cc", "claude"], mode="text", timeout=90, effort="low")
    text = scrub(str(r)) if r else ""
    print(f"{time.strftime('%H:%M:%S')} job {job['id'][:8]} -> {r.provider or 'none'} "
          f"in {time.time() - started:.0f}s{'' if text else ' (no answer: ' + str(r.error)[:120] + ')'}", flush=True)
    return {"id": job["id"], "text": text} if text else {"id": job["id"], "error": "failed"}


def slot(n: int) -> None:
    backoff = 2.0
    while True:
        try:
            status, job = post("/bridge/poll")
            backoff = 2.0
            if status == 200 and job:
                post("/bridge/answer", answer(job))
        except urllib.error.HTTPError as e:
            if e.code == 401:
                print("bridge token rejected by the Worker; stopping", file=sys.stderr, flush=True)
                os._exit(2)
            print(f"slot {n}: HTTP {e.code}; retrying in {backoff:.0f}s", file=sys.stderr, flush=True)
            time.sleep(backoff)
            backoff = min(backoff * 2, 60)
        except Exception as e:  # network trouble: wait and poll again
            print(f"slot {n}: {type(e).__name__}: {e}; retrying in {backoff:.0f}s", file=sys.stderr, flush=True)
            time.sleep(backoff)
            backoff = min(backoff * 2, 60)


def main() -> int:
    if not TOKEN:
        print("BRIDGE_TOKEN is not set; run through credvault exec (see worker/README.md)", file=sys.stderr)
        return 2
    print(f"paper-chat bridge: {SLOTS} slot(s) polling {URL}", flush=True)
    threads = [threading.Thread(target=slot, args=(i,), daemon=True) for i in range(SLOTS)]
    for t in threads:
        t.start()
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
