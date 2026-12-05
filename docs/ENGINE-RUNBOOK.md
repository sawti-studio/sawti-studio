# Engine runbook

Everything needed to bring the voice engine back up, point the site at it, and
get a real file out of it. Written on 2026-12-05 after a night that lost six
hours to problems this page now answers in a paragraph each.

## What the engine is

`engine/srv.py` is a FastAPI app around VoiceTut-TTS (`Mohammedaly22/VoiceTut-TTS`),
served by uvicorn as module `srv:app`. There is no `app.py`; a command that says
`app:app` starts nothing and looks like a crash. It runs on a Colab VM today
(`engine/colab.ipynb`), which means a single process, a single event loop, and no
GPU unless the runtime has one.

## Start it

```
pkill -9 -f "uvicorn srv:app"; sleep 2
cd /content && HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 SAWTI_KEY=<engine key> \
  nohup python -m uvicorn srv:app --host 0.0.0.0 --port 8000 > srv.log 2>&1 &
```

The two `*_OFFLINE` variables are not optional on a machine that already has the
models cached. Without them the process starts, binds the port, and then hangs
inside a Hugging Face hub call that has no timeout, so the event loop never
accepts a request. It looks exactly like a compute-bound spin loop in `ps`; it is
not. With them, it serves in seconds.

Verify with `curl -s -m 5 http://127.0.0.1:8000/health`, which must print
`{"ok":true}`. Use `127.0.0.1`, not `localhost`: name resolution in the Colab
container is not reliable.

A missing `SAWTI_KEY` does not fail loudly. The engine answers every request with
`{"error":"unauthorized"}` and HTTP **200**, so a naive check reads it as success.

The engine key lives in the Worker secret `SAWTI_TTS_KEY` and in the vault. It is
never written into this repo, a chat message, or a log line.

## The /speak contract

`POST /speak` with a JSON body:

| field | meaning |
| --- | --- |
| `key` | the engine key; must equal `SAWTI_KEY` in the process environment |
| `text` | what to say |
| `ref_audio_b64` | base64 of the reference recording (any format; it is transcoded with ffmpeg to 24 kHz mono) |
| `ref_text` | optional transcript of the reference |
| `language` | `"ar"` or `"en"` |
| `num_step` | diffusion steps, default 32 |

It replies `{"wav_b64": "...", "sr": 24000}`, or `{"error": "..."}` with the
traceback in the body.

**There is no dialect parameter.** The engine is told a language, nothing more.
Egyptian, Gulf and Modern Standard Arabic are not selectable, and a single cloned
reference cannot be re-accented by a flag. Dialect in the product is the accent of
a library voice, not a switch on the cloned one. Any interface that offers a
dialect choice on a cloned voice is promising something the engine cannot do.

The model loads once into a module global and is reused, so the first request
after a start pays the load and later ones do not.

## The reference recording

The owner's clone (`v_ccf717c4865b`, name Moustafa, public library voice) keeps its
reference in the Neon table `ref_audio`: columns `user_id`, `mime`, `b64`,
`seconds`. It is 14.1 s of ogg. Read it over the Neon HTTP endpoint:

```
POST https://<neon-host>/sql
header Neon-Connection-String: <connection string>
body {"query": "SELECT b64 FROM ref_audio ORDER BY created_at DESC LIMIT 1"}
```

Rows come back as objects keyed by column name, not arrays.

## Point the site at the engine

The Worker keeps the engine URL in the `settings` table and exposes:

- `POST /api/engine/url` with body `{"url": "https://..."}`, header
  `x-engine-key: <SAWTI_TTS_KEY>`, and a **browser User-Agent**. Without the UA
  the request is refused with 403.
- `GET /api/engine/health` returns `{"up": true|false}` after probing the stored
  URL. The interface uses it to decide between the generate button and the
  queued-engine message.

The browser client generates with `POST /api/tts`, body
`{"text", "voiceId", "toneId", "speed"}`, authenticated by session cookie. It
writes a row to `generations` and the audio to `audio_files` when the engine
answers.

## Getting a public URL to the engine

### Named tunnel (needs a zone, which we do not have)

A named Cloudflare tunnel is the right shape: `POST /accounts/{id}/cfd_tunnel`
with `config_src=cloudflare`, then a DNS CNAME `<hostname>.cfargotunnel.com` on a
zone in the same account, then `cloudflared tunnel run --token ...` on the engine
machine, which reconnects by itself forever.

It cannot be done on the current account: the Cloudflare account that owns the
Worker has **zero zones**. `dash.cloudflare.com/<account>/domains/overview` shows
"No data available". `workers.dev` is a shared hostname, not a zone, so there is
nothing to hang a CNAME on. Adding a domain is the only way to open this path, and
that costs money, so it needs the owner's approval first.

### Free tunnels (do not use for generation)

Quick tunnels (`trycloudflare`, `pinggy`, `localhost.run`, `serveo`) all fail the
same way: they will hold a short request, then drop the connection in the middle
of a multi-minute synthesis. When that happens the client sees a reset, the Worker
never writes a `generations` row, and the tunnel is dead afterwards. `cloudflared`
is not installed on the Colab VM any more, so that route starts with a 127.

They are fine for a `/health` probe. They are not fine for `/speak`.

## Plan B: the pull relay

The durable shape while the engine lives on a machine we do not control.

1. The interface enqueues a job: text, voice, reference id, a job id, state
   `queued`.
2. The engine process polls the Worker (`GET /api/engine/jobs/next`) with the
   engine key, over an ordinary outbound HTTPS request. Nothing has to stay open.
3. It synthesises, then posts the wav back (`POST /api/engine/jobs/{id}/result`).
4. The interface polls its own job row and plays the audio.

What it buys: no inbound URL, no tunnel, no zone, no public hostname, and a
generation that survives a dropped connection because the work is claimed by job
id rather than tied to a live socket. What it costs: a Worker route pair, a job
table, an engine poller, and an interface that shows progress instead of waiting
on one request.

Build it when the engine is staying on Colab. If the engine moves to Modal with a
GPU and a stable URL, it is unnecessary.

## Colab operational hazards

- **One kernel.** A cell that loops forever blocks every cell queued behind it;
  they sit as "Waiting to finish the current execution" and never run. Check which
  cell a run button belongs to before clicking it. One misclick on the wrong cell
  cost a whole evening's window.
- **Never click "Run all"** on `colab.ipynb`. It re-runs the tunnel cells, which
  start their own retry loops.
- **Interrupt** through the Runtime menu ("Interrupt execution"). The menu item is
  disabled while the page is not attached to a runtime.
- **The terminal panel can drop** ("[disconnected]") and then ignores input. A
  notebook code cell is the more reliable way to run a shell command, and it
  survives the panel dying.
- **The browser session signs out.** Colab then shows "Google sign-in required"
  and offers to allocate a new runtime. A new runtime means `/content` is empty
  and the 4.6 GB of cached models have to come back down, which is not a
  tonight-sized job.

## Getting a file back off the VM

Do not rely on a tunnel to fetch a finished wav. Insert it into a scratch table
(`CREATE TABLE IF NOT EXISTS xfer_audio(tag text, data text)`) as base64 from the
VM, then read that table from the outside and write the bytes to a file. It works
regardless of what the network is doing, and it is easy to clean up.
