import base64, io, os, subprocess, tempfile, wave
import numpy as np
from fastapi import FastAPI, Request
from voicetut_tts import VoiceTutTTS

app = FastAPI()
T = None


def _lang(v):
    """The model is Egyptian-first: its own language id is arz."""
    v = (v or "arz").strip().lower()
    if v in ("ar", "ar-eg", "arz", "ar_eg", ""):
        return "arz"
    if v.startswith("en"):
        return "en"
    return v


def _stretch(wav_in, wav_out, speed):
    """Speed is applied to the finished audio with ffmpeg atempo, which changes
    tempo without changing pitch. atempo only accepts 0.5-2.0 per stage, so
    anything outside that is chained."""
    s = float(speed)
    chain = []
    while s > 2.0:
        chain.append("atempo=2.0"); s /= 2.0
    while s < 0.5:
        chain.append("atempo=0.5"); s /= 0.5
    chain.append("atempo=%.4f" % s)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav_in,
                    "-filter:a", ",".join(chain), wav_out], check=True)


@app.post("/speak")
async def speak(req: Request):
    global T
    d = await req.json()
    if d.get("key") != os.environ.get("SAWTI_KEY", ""):
        return {"error": "unauthorized"}
    ref = None
    tmp = []
    try:
        if d.get("ref_audio_b64"):
            f = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
            f.write(base64.b64decode(d["ref_audio_b64"])); f.close()
            tmp.append(f.name)
            ref = f.name + ".wav"
            tmp.append(ref)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name,
                            "-ac", "1", "-ar", "24000", ref], check=True)
        if T is None:
            T = VoiceTutTTS.from_pretrained("mohammedaly22/VoiceTut-TTS", device="cuda", dtype="float16")
        kw = {}
        try:
            g = float(d.get("guidance_scale") or 0)
            if g > 0:
                kw["guidance_scale"] = g
        except Exception:
            pass
        w = T.synthesize(d["text"], ref_audio=ref, ref_text=d.get("ref_text") or None,
                         language=_lang(d.get("language")),
                         num_step=int(d.get("num_step", 32)), **kw)
        pcm = (np.clip(w, -1, 1) * 32767).astype("int16").tobytes()
        b = io.BytesIO(); x = wave.open(b, "wb"); x.setnchannels(1); x.setsampwidth(2)
        x.setframerate(T.sampling_rate); x.writeframes(pcm); x.close()
        raw = b.getvalue()

        speed = 1.0
        try:
            speed = float(d.get("speed") or 1.0)
        except Exception:
            speed = 1.0
        if abs(speed - 1.0) > 0.01:
            src = tempfile.NamedTemporaryFile(delete=False, suffix=".wav"); src.write(raw); src.close()
            dst = src.name + ".out.wav"
            tmp.extend([src.name, dst])
            _stretch(src.name, dst, speed)
            raw = open(dst, "rb").read()

        return {"wav_b64": base64.b64encode(raw).decode(), "sr": T.sampling_rate,
                "speed": speed, "num_step": int(d.get("num_step", 32))}
    except Exception as e:
        import traceback
        return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1200:]}
    finally:
        for p in tmp:
            try:
                os.unlink(p)
            except OSError:
                pass


@app.get("/health")
def health():
    return {"ok": True, "model": "loaded" if T is not None else "cold", "speed": "atempo"}
