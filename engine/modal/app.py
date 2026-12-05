"""Vela Voice Studio engine on Modal — T4, scale to zero, stable URL.

Same contract the Worker already speaks to the Colab engine and the HF Space, so
switching over is a URL and a key, not a rewrite:

    GET  /health  -> {"ok": true, "model": "loaded" | "cold", ...}
    POST /speak   -> {"wav_b64", "sr", "seconds", "synth_seconds", "load_seconds"}
                     or {"error": "..."}

Deploy (needs `modal token new` on the owner's machine first):
    modal deploy engine/modal/app.py

Then set, on the Worker:
    SAWTI_TTS_URL = https://<workspace>--vela-tts-engine.modal.run
    SAWTI_TTS_KEY = the same shared key the notebook uses
and POST /api/engine/url once with that key, or just write settings.tts_url.

Weights live in the Modal Volume `vela-tts-weights`, so a cold start re-downloads
nothing: the volume is mounted at /weights and the model is loaded from there.
"""
import base64
import io
import os
import subprocess
import tempfile
import time
import traceback
import wave

import modal

MODEL_ID = os.environ.get("SAWTI_MODEL", "mohammedaly22/VoiceTut-TTS")
CACHE = "/weights"

app = modal.App("vela-tts")

# torch + torchaudio from the CUDA wheel index, the same pins the notebook uses.
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git", "libsndfile1")
    .pip_install(
        "torch==2.4.1",
        "torchaudio==2.4.1",
        index_url="https://download.pytorch.org/whl/cu121",
    )
    .pip_install("fastapi[standard]", "numpy", "soundfile", "huggingface_hub")
    .pip_install("git+https://github.com/k2-fsa/OmniVoice.git")
    .env(
        {
            "HF_HOME": CACHE + "/hf",
            "TRANSFORMERS_CACHE": CACHE + "/hf",
            "TORCH_HOME": CACHE + "/torch",
        }
    )
)

weights = modal.Volume.from_name("vela-tts-weights", create_if_missing=True)

# one warm container per GPU; a single generation takes a few seconds, so a
# couple of concurrent requests share the model behind a lock
_T = None


def _load():
    """Load the model from the volume. Paid only on a cold start."""
    global _T
    if _T is not None:
        return _T
    from voicetut_tts import VoiceTutTTS

    t0 = time.time()
    _T = VoiceTutTTS.from_pretrained(MODEL_ID, device="cuda", dtype="float32", cache_dir=CACHE)
    print(f"model loaded in {round(time.time() - t0, 1)}s", flush=True)
    return _T


# The shared key travels in the body, exactly as the Colab engine expects. Create
# the secret once the account exists, then uncomment the secrets= line below:
#   modal secret create vela-tts-key SAWTI_KEY=<the same key the Worker holds>
@app.function(
    image=image,
    gpu="T4",
    # secrets=[modal.Secret.from_name("vela-tts-key")],
    volumes={CACHE: weights},
    timeout=600,
    scaledown_window=300,   # keep a warm container for 5 idle minutes, then stop billing
    min_containers=0,       # scale to zero
)
@modal.concurrent(max_inputs=4)
@modal.asgi_app()
def engine():
    from fastapi import FastAPI, Request

    web = FastAPI()

    def key_ok(d):
        want = os.environ.get("SAWTI_KEY", "")
        return (not want) or d.get("key") == want

    @web.get("/health")
    def health():
        return {"ok": True, "model": "loaded" if _T is not None else "cold"}

    @web.get("/warm")
    def warm():
        t0 = time.time()
        _load()
        return {"ok": True, "waited": round(time.time() - t0, 1)}

    @web.post("/speak")
    async def speak(req: Request):
        d = await req.json()
        if not key_ok(d):
            return {"error": "unauthorized"}
        ref = None
        tmp = []
        try:
            if d.get("ref_audio_b64"):
                f = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
                f.write(base64.b64decode(d["ref_audio_b64"]))
                f.close()
                tmp.append(f.name)
                ref = f.name + ".wav"
                tmp.append(ref)
                subprocess.run(
                    ["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-ac", "1", "-ar", "24000", ref],
                    check=True,
                )
            T = _load()
            t0 = time.time()
            w = T.synthesize(
                d["text"],
                ref_audio=ref,
                ref_text=d.get("ref_text") or None,
                language=d.get("language", "ar"),
                num_step=int(d.get("num_step", 32)),
            )
            synth = round(time.time() - t0, 1)
            import numpy as np

            pcm = (np.clip(w, -1, 1) * 32767).astype("int16").tobytes()
            b = io.BytesIO()
            x = wave.open(b, "wb")
            x.setnchannels(1)
            x.setsampwidth(2)
            x.setframerate(T.sampling_rate)
            x.writeframes(pcm)
            x.close()
            return {
                "wav_b64": base64.b64encode(b.getvalue()).decode(),
                "sr": T.sampling_rate,
                "seconds": len(pcm) / 2 / T.sampling_rate,
                "synth_seconds": synth,
            }
        except Exception as e:
            return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1200:]}
        finally:
            for p in tmp:
                try:
                    os.unlink(p)
                except OSError:
                    pass

    return web


@app.function(image=image, volumes={CACHE: weights}, timeout=3600, gpu="T4")
def prefetch():
    """Run once (`modal run engine/modal/app.py::prefetch`) to pull the weights
    into the volume, so the first real request is a warm start, not a download."""
    _load()
    weights.commit()
    print("weights cached in", CACHE, flush=True)
