"""Vela engine supervisor for Colab.

Runs the VoiceTut-TTS server on :8000, keeps a public tunnel open, and keeps the
studio pointed at it. Everything happens in one cell, and the cell never exits,
so a dead tunnel or a dead server is repaired in place instead of waiting for a
human to press Run all again.

Registration goes to the live Worker (vela-voice-studio.0exjcf.workers.dev) with
a browser-like User-Agent: Cloudflare answers 403 to the default Python-urllib
agent from cloud IPs, which is what silently broke every earlier re-registration.
"""
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

KEY = os.environ["SAWTI_KEY"]
WORKER = os.environ.get("SAWTI_WORKER", "https://vela-voice-studio.0exjcf.workers.dev")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
LOCAL = "http://localhost:8000/health"

SRV = r'''
import base64, io, os, subprocess, tempfile, threading, time, traceback, wave
import numpy as np
from fastapi import Body, FastAPI

app = FastAPI()
_T = None
_LOAD_LOCK = threading.Lock()
_SYNTH_LOCK = threading.Lock()
_LOAD_SECONDS = None


def load_model():
    """Load once, at startup.

    The first version loaded inside /speak, on the single event loop: a cold
    request blocked everything for minutes and /health died with it, which made a
    healthy engine look dead. Loading happens in a background thread at import
    and is reused by every later request.
    """
    global _T, _LOAD_SECONDS
    if _T is not None:
        return _T
    with _LOAD_LOCK:
        if _T is not None:
            return _T
        import torch
        from voicetut_tts import VoiceTutTTS
        dev = "cuda" if torch.cuda.is_available() else "cpu"
        t0 = time.time()
        _T = VoiceTutTTS.from_pretrained("mohammedaly22/VoiceTut-TTS", device=dev,
                                         dtype="float16" if dev == "cuda" else "float32")
        _LOAD_SECONDS = round(time.time() - t0, 1)
    return _T


def _warm():
    try:
        load_model()
    except Exception:
        traceback.print_exc()


threading.Thread(target=_warm, daemon=True).start()


@app.get("/health")
def health():
    return {"ok": True, "model": "loaded" if _T is not None else "cold", "load_seconds": _LOAD_SECONDS}


@app.post("/speak")
def speak(body: dict = Body(...)):
    """Sync on purpose: FastAPI runs a plain def in its threadpool, so a long
    synthesis no longer holds the event loop and /health keeps answering."""
    if body.get("key") != os.environ.get("SAWTI_KEY", ""):
        return {"error": "unauthorized"}
    ref = None
    src = None
    try:
        if body.get("ref_audio_b64"):
            tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
            src = tmp.name
            tmp.write(base64.b64decode(body["ref_audio_b64"])); tmp.close()
            ref = src + ".wav"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                            "-ac", "1", "-ar", "24000", ref], check=True)
        T = load_model()
        with _SYNTH_LOCK:
            w = T.synthesize(body["text"], ref_audio=ref, ref_text=body.get("ref_text") or None,
                             language=body.get("language", "ar"), num_step=int(body.get("num_step", 32)))
        pcm = (np.clip(w, -1, 1) * 32767).astype("int16").tobytes()
        b = io.BytesIO(); x = wave.open(b, "wb"); x.setnchannels(1); x.setsampwidth(2)
        x.setframerate(T.sampling_rate); x.writeframes(pcm); x.close()
        return {"wav_b64": base64.b64encode(b.getvalue()).decode(), "sr": T.sampling_rate}
    except Exception as e:
        return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1200:]}
    finally:
        for p in (ref, src):
            try:
                if p and os.path.exists(p):
                    os.remove(p)
            except Exception:
                pass
'''


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def sh(cmd):
    print("+", cmd[:100], flush=True)
    subprocess.run(cmd, shell=True)


def get(url, timeout=20):
    try:
        req = urllib.request.Request(url, headers={"user-agent": UA})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode()[:300]
    except Exception:
        return None


def register(url):
    body = json.dumps({"url": url}).encode()
    try:
        req = urllib.request.Request(
            WORKER + "/api/engine/url",
            data=body,
            headers={"content-type": "application/json", "x-engine-key": KEY, "user-agent": UA},
        )
        with urllib.request.urlopen(req, timeout=25) as r:
            log("REGISTER", r.read().decode()[:200])
            return True
    except Exception as e:
        log("REGISTER FAILED", e)
        return False


def server_up():
    return get(LOCAL, 8) is not None


def start_server():
    log("starting uvicorn")
    open("srv.py", "w").write(SRV)
    # HF_HUB_OFFLINE / TRANSFORMERS_OFFLINE are not optional once the models are
    # cached: without them the process binds the port and then hangs forever inside
    # a hub call that has no timeout, which looks like a CPU spin but is not.
    env = dict(os.environ, SAWTI_KEY=KEY, HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")
    subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "srv:app", "--host", "0.0.0.0", "--port", "8000"],
        env=env, stdout=open("uv.log", "w"), stderr=subprocess.STDOUT,
    )
    for _ in range(60):
        time.sleep(2)
        if server_up():
            log("uvicorn is up")
            return True
    log("uvicorn did not come up - see uv.log")
    return False


def try_cloudflared(seconds=45):
    if not os.path.exists("./cf"):
        sh("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/"
           "cloudflared-linux-amd64 -O /tmp/cf.new && mv /tmp/cf.new ./cf && chmod +x ./cf")
    sh("pkill -f 'cf tunnel' ; rm -f tunnel.log")
    subprocess.Popen("nohup ./cf tunnel --url http://localhost:8000 --no-autoupdate > tunnel.log 2>&1 &", shell=True)
    for _ in range(max(1, seconds // 2)):
        time.sleep(2)
        try:
            m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", open("tunnel.log").read())
        except Exception:
            continue
        if m:
            return m.group(0)
    return None


def try_localhostrun(seconds=90):
    """localhost.run prints a dashboard link (admin.localhost.run) as well as the
    real tunnel, so only a bare random subdomain on lhr.life counts."""
    sh("pkill -f 'localhost.run' ; rm -f lh.log")
    subprocess.Popen(
        "nohup ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "
        "-o ServerAliveInterval=30 -R 80:localhost:8000 nokey@localhost.run > lh.log 2>&1 &",
        shell=True,
    )
    for _ in range(max(1, seconds // 2)):
        time.sleep(2)
        try:
            m = re.search(r"https://([a-z0-9]{6,})\.lhr\.life", open("lh.log").read())
        except Exception:
            continue
        if m and m.group(1) != "admin":
            return m.group(0)
    return None


def wait_health(url, seconds=45):
    """A fresh quick tunnel prints its hostname before Cloudflare has finished
    wiring it up, so a single immediate check says nothing. Give it time."""
    for _ in range(max(1, seconds // 3)):
        if get(url + "/health", 20):
            return True
        time.sleep(3)
    return False


def open_tunnel():
    for attempt in range(2):
        url = try_cloudflared(45)
        if not url:
            log("cloudflared gave no URL (429 is the usual reason), trying the ssh tunnel")
            url = try_localhostrun(90)
        if url:
            log("TUNNEL", url)
            if wait_health(url):
                register(url)
                return url
            log("tunnel URL still not answering /health after 45s:", url)
        time.sleep(5)
    return None


# --- dependencies -----------------------------------------------------------
sh("pip -q install torch torchaudio --index-url https://download.pytorch.org/whl/cu121")
sh("pip -q install git+https://github.com/k2-fsa/OmniVoice.git")
sh('pip -q install "voicetut-tts @ git+https://github.com/MohammedAly22/VoiceTuT-TTS.git@'
   '44cba00cd3ddb04b5213353e19e960045e332da7"')
sh("pip -q install fastapi uvicorn soundfile")
sh("apt-get -qq install -y ffmpeg > /dev/null 2>&1 || true")

import glob as _glob
for p in _glob.glob("/usr/local/lib/python3*/dist-packages/transformers/distributed/pipeline_parallel.py"):
    s = open(p).read()
    if "import torch.nn as nn" not in s:
        open(p, "w").write("import torch.nn as nn\n" + s)
log("imports:", subprocess.run([sys.executable, "-c", "import omnivoice, voicetut_tts; print('ok')"],
                               capture_output=True, text=True).stdout.strip() or "FAILED")

# --- supervisor -------------------------------------------------------------
if not server_up():
    start_server()

url = open_tunnel()
while True:
    time.sleep(45)
    if not server_up():
        log("ENGINE PROCESS IS DOWN - restarting uvicorn")
        start_server()
    if url and get(url + "/health", 25):
        continue
    log("tunnel lost, opening a new one")
    url = open_tunnel() or url
