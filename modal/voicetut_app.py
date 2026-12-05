"""Vela Voice Studio — our own VoiceTut-TTS inference on Modal.

Two endpoints:
  POST /speak  {key, text, ref_audio_b64?, ref_text?, speaker?, num_step?, speed?, language?}
               -> {wav_b64, sr, seconds, ms}
  GET  /health -> {ok, model, gpu}

Voice cloning is zero-shot: the reference clip is passed with every request,
so a "cloned voice" is our stored reference audio, not a server-side profile.
"""
import base64
import os
import subprocess
import tempfile
import time
import wave

import modal

APP_NAME = "sawti-voicetut"
MODEL = "mohammedaly22/VoiceTut-TTS"
VT_COMMIT = "44cba00cd3ddb04b5213353e19e960045e332da7"

app = modal.App(APP_NAME)


def _download_models():
    from huggingface_hub import snapshot_download
    snapshot_download(MODEL)


image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1", "git", "git-lfs")
    .pip_install("torch==2.5.1", "torchaudio==2.5.1",
                 index_url="https://download.pytorch.org/whl/cpu")
    .pip_install("numpy<2", "soundfile", "huggingface_hub")
    .pip_install("omnivoice @ git+https://github.com/k2-fsa/OmniVoice.git")
    .pip_install(f"voicetut-tts @ git+https://github.com/MohammedAly22/VoiceTuT-TTS.git@{VT_COMMIT}")
    # transformers 5.26.0 ships pipeline_parallel.py without importing torch.nn,
    # which breaks the omnivoice import; pin a 5.x that loads, and fail the build
    # loudly if it does not.
    .pip_install("transformers==5.25.0")
    .run_commands("python -c 'import omnivoice, voicetut_tts; print(\"imports ok\")'")
    .run_function(_download_models)
)

_tts = None


def get_tts():
    global _tts
    if _tts is None:
        from voicetut_tts import VoiceTutTTS
        _tts = VoiceTutTTS.from_pretrained(MODEL, device="cpu", dtype="float32")
    return _tts


def _to_wav24k(raw: bytes) -> str:
    src = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
    src.write(raw)
    src.close()
    out = src.name + ".wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src.name,
                    "-ac", "1", "-ar", "24000", out], check=True)
    return out


def _wav_bytes(arr, sr):
    import numpy as np
    pcm = (np.clip(arr, -1, 1) * 32767).astype("int16").tobytes()
    buf = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
    with wave.open(buf.name, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm)
    data = open(buf.name, "rb").read()
    return data


def _check(key):
    want = os.environ.get("SAWTI_KEY", "")
    return bool(want) and key == want


@app.function(image=image, cpu=8.0, memory=16384, timeout=1800, scaledown_window=900,
              secrets=[modal.Secret.from_name("sawti-modal")])
@modal.fastapi_endpoint(method="POST", docs=False)
def speak(req: dict):
    t0 = time.time()
    if not _check(req.get("key", "")):
        return {"error": "unauthorized"}
    text = (req.get("text") or "").strip()
    if not text:
        return {"error": "text is empty"}
    ref_path = None
    try:
        if req.get("ref_audio_b64"):
            ref_path = _to_wav24k(base64.b64decode(req["ref_audio_b64"]))
        tts = get_tts()
        kwargs = {
            "num_step": int(req.get("num_step") or 32),
            "speed": float(req.get("speed") or 1.0),
        }
        if req.get("guidance_scale"):
            kwargs["guidance_scale"] = float(req["guidance_scale"])
        if ref_path:
            wav = tts.synthesize(text, ref_audio=ref_path,
                                 ref_text=req.get("ref_text") or None,
                                 language=req.get("language") or "ar", **kwargs)
        else:
            wav = tts.synthesize(text, speaker=req.get("speaker") or "Mohammed",
                                 language=req.get("language") or "ar", **kwargs)
        data = _wav_bytes(wav, tts.sampling_rate)
        return {
            "wav_b64": base64.b64encode(data).decode(),
            "sr": tts.sampling_rate,
            "seconds": round(len(data) / 2 / tts.sampling_rate, 2),
            "ms": int((time.time() - t0) * 1000),
        }
    except Exception as e:  # surfaced to the caller, not swallowed
        import traceback
        return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1500:]}
    finally:
        if ref_path and os.path.exists(ref_path):
            os.unlink(ref_path)


@app.function(image=image, timeout=300, scaledown_window=600)
@modal.fastapi_endpoint(method="GET", docs=False)
def health():
    return {"ok": True, "app": APP_NAME, "model": MODEL}
