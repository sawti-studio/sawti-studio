"""Vela Voice Studio engine on a Hugging Face Space (CPU).

Same contract as the Colab engine, so the Worker can point at either one:
  GET  /health  -> {"ok": true, "model": "loaded" | "cold"}
  POST /speak   -> {"wav_b64": ..., "sr": ...} or {"error": ...}

The body carries the shared key; the Space itself is public so the Worker needs
no Hugging Face token to reach it.
"""
import base64
import io
import os
import subprocess
import tempfile
import threading
import time
import traceback
import wave

import numpy as np
from fastapi import FastAPI, Request

app = FastAPI()

KEY = os.environ.get("SAWTI_KEY", "")
MODEL_ID = os.environ.get("SAWTI_MODEL", "mohammedaly22/VoiceTut-TTS")

_T = None
_LOCK = threading.Lock()
_LOAD_SECONDS = None


def _load():
    """Load once. The first request after a sleep pays this."""
    global _T, _LOAD_SECONDS
    if _T is not None:
        return _T
    with _LOCK:
        if _T is not None:
            return _T
        from voicetut_tts import VoiceTutTTS
        t0 = time.time()
        _T = VoiceTutTTS.from_pretrained(MODEL_ID, device="cpu", dtype="float32")
        _LOAD_SECONDS = round(time.time() - t0, 1)
    return _T


@app.get("/health")
def health():
    return {"ok": True, "model": "loaded" if _T is not None else "cold", "load_seconds": _LOAD_SECONDS}


@app.get("/warm")
def warm():
    t0 = time.time()
    _load()
    return {"ok": True, "load_seconds": _LOAD_SECONDS, "waited": round(time.time() - t0, 1)}


@app.post("/speak")
async def speak(req: Request):
    d = await req.json()
    if KEY and d.get("key") != KEY:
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
            "load_seconds": _LOAD_SECONDS,
        }
    except Exception as e:
        return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1200:]}
    finally:
        for p in tmp:
            try:
                os.unlink(p)
            except OSError:
                pass
