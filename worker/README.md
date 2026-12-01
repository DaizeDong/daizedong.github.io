# Paper Chat ("Ask AI")

Every publication with an `id` in `_data/publications.yml` gets an **Ask AI** button. It opens a chat that answers questions about that paper, either as a neutral research assistant or as an AI simulation of the author.

## How It Fits Together

```
browser ──POST /chat──▶ Cloudflare Worker ──queue──▶ ChatRelay (Durable Object)
                                                        ▲            │
                                     POST /bridge/answer│            │POST /bridge/poll (long poll)
                                                        │            ▼
                                               bridge.py on the owner's machine
                                                        │
                                                        └─ llmcall mode="text" (cc, then claude)
```

- `src/index.ts`: the Worker. It validates the request, applies the limits, builds the prompt from the paper text and the conversation, queues it, and streams the answer back as server-sent events. `/status` tells the page whether the bridge is connected.
- `bridge/bridge.py`: runs on the owner's machine and only makes outbound requests. It long-polls the Worker, answers each job with llmcall's tool-less text mode, removes private details (email addresses other than the public one, home paths, the account name) and posts the answer back.
- `scripts/build_corpus.py`: downloads each paper's arXiv PDF and writes `src/papers.json` (main text without references). The file is bundled at deploy time and not committed.

## Safety and Limits

- Visitor text never runs with tools: llmcall `mode="text"` passes `--tools ""`, loads no settings or CLAUDE.md, keeps no session, and skips providers that cannot run without tools.
- The bridge token is a Worker secret and lives in credvault (`paper-chat-bridge`); the page never sees it.
- Limits: 6 questions per minute and 25 per day per visitor, 150 per day for the whole site (`wrangler.toml`).
- Only the origins in `ALLOWED_ORIGINS` may call `/chat`.
- When the bridge is not connected, the dialog says the assistant is offline instead of waiting.

## Operating It

The bridge is the scheduled task `PaperChatBridge` (declared in `automation/tasks.json`, installed with `background_task_core install-skill`). It starts at logon and stays resident; the console shows it like any other task.

Deploy after changing the Worker or the paper list (the Cloudflare token needs Workers edit rights):

```sh
python worker/scripts/build_corpus.py
cd worker && npm install && npx wrangler deploy
```

Set or rotate the bridge token: update it in credvault, then `npx wrangler secret put BRIDGE_TOKEN` with the same value and restart the task.

To turn the feature off, remove `chat_endpoint` from `_data/profile.yml`; the buttons and dialog disappear on the next build.
