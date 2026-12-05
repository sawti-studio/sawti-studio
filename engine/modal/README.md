# Vela TTS on Modal

The engine the site uses today is a free Colab T4 behind a cloudflared quick
tunnel. It works and it drops every few hours. This directory is the same engine
packaged for Modal, which gives a stable HTTPS URL, scale to zero, and a T4 that
starts in seconds instead of a browser session that can die.

Nothing here is deployed. The Colab path stays the live one until the owner's
account exists and the URL is switched.

## What it is

- `app.py` — one Modal app, `vela-tts`:
  - `GET /health` → `{"ok": true, "model": "loaded" | "cold"}`
  - `POST /speak` → `{"wav_b64", "sr", "seconds", "synth_seconds"}` or `{"error"}`
  Same request body the Worker already sends (`key`, `text`, `language`,
  `num_step`, `speed`, optional `ref_audio_b64` / `ref_text`), so the switch is a
  URL and a key, not a code change.
- Weights live in the Modal Volume `vela-tts-weights` mounted at `/weights`
  (HF cache inside it), so a cold start loads from disk, not from the network.
- `gpu="T4"`, `min_containers=0`, `scaledown_window=300`: no container and no
  charge while idle; a warm container is kept for five idle minutes.

## What the owner has to do in his own account (two things)

1. Sign up at modal.com and add a payment method. The Starter plan includes $30
   of compute every month; past that the card is charged, so set the workspace
   spend limit to $30 (Settings → Usage/Billing → spend limit).
2. From his machine, once: `pip install modal` then `modal token new`. That
   writes the token to `~/.modal.toml` and authorises deploys.

After that, from the repo:

    modal secret create vela-tts-key SAWTI_KEY=<the key>
    modal run engine/modal/app.py::prefetch     # one-off: pull weights into the volume
    modal deploy engine/modal/app.py            # prints the stable URL

Then on the Worker side: set `SAWTI_TTS_URL` to the printed URL and
`SAWTI_TTS_KEY` to the same key (or POST it to `/api/engine/url`), and stop the
Colab keep-alive.

## Cost, at Modal's published rates

T4 is $0.59 per GPU-hour, billed per second while a container is up.

- Warm generation (what almost every request is): the model is already in memory,
  so it is the synthesis time only — a few seconds of GPU. A 50-character line
  took 4.5–8.7 s on the Colab T4; call it ~0.002 h, about **1.3 cents**.
- Cold start after five idle minutes: container boot plus loading weights from
  the volume, roughly 20–60 s of GPU depending on the image cache, about
  **0.3–1 cent**, once per idle period.
- The $30 monthly credit therefore covers roughly 50 GPU-hours: thousands of
  generations a month, or the site idling warm most of the day.

These are estimates from the published rate and the timings measured on Colab's
T4; the first real numbers come from Modal's own usage view after the first day.


## Deployment findings (Dec 5, 2026)

- **GPU needs a payment method.** `modal deploy` on `gpu="T4"` fails with
  `Error: Please add a payment method to use T4 GPU functions.` A Starter
  workspace with free credits is not enough.
- **CPU is not a workaround.** `SAWTI_GPU=cpu` deploys and serves `/health`,
  but the model needs CUDA: `VoiceTutTTS.from_pretrained` reaches
  `torch.cuda._lazy_init()` and dies with
  `Found no NVIDIA driver on your system`.
- **Do not pin torch.** The Colab notebook pins torch 2.4.1+cu121; in a fresh
  image that makes pip resolve `transformers` 5.x, which then disables PyTorch
  ("PyTorch >= 2.6 is required but found 2.4.1+cu121") and omnivoice fails on
  `cannot import name 'HiggsAudioV2TokenizerModel'`. Letting pip resolve torch
  from the model's own requirements is the working arrangement.
- **The transformers patch must run at container start.** `voicetut_tts` needs
  `import torch.nn as nn` inside `transformers/distributed/pipeline_parallel.py`.
  `run_commands` at build time found no file to patch; `_patch_transformers()`
  inside `_load()` is the reliable place.
