---
title: Vela Voice Studio engine
emoji: 🎙️
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
---

# Vela Voice Studio engine

Zero-shot Arabic voice cloning on the VoiceTuT model, CPU only.

- `GET /health` — liveness and whether the model is loaded.
- `POST /speak` — `{key, text, language, num_step, ref_audio_b64, ref_text, speaker}` → `{wav_b64, sr, seconds, synth_seconds}`.

Set `SAWTI_KEY` in this Space's settings (Repository secrets) to the same key the
Worker holds; without it the endpoint accepts any caller. The Colab tunnel stays
as the fallback engine.
