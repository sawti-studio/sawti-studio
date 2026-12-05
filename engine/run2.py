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
import base64, io, os, subprocess, tempfile, wave
import numpy as np
from fastapi import FastAPI, Request
from voicetut_tts import VoiceTutTTS
app = FastAPI()
T = None
@app.post("/speak")
async def speak(req: Request):
    global T
    d = await req.json()
    if d.get("key") != os.environ.get("SAWTI_KEY", ""):
        return {"error": "unauthorized"}
    ref = None
    try:
        if d.get("ref_audio_b64"):
            f = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
            f.write(base64.b64decode(d["ref_audio_b64"])); f.close()
            ref = f.name + ".wav"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-ac", "1", "-ar", "24000", ref], check=True)
        if T is None:
            import torch
            dev = "cuda" if torch.cuda.is_available() else "cpu"
            T = VoiceTutTTS.from_pretrained("mohammedaly22/VoiceTut-TTS", device=dev,
                                            dtype="float16" if dev == "cuda" else "float32")
        w = T.synthesize(d["text"], ref_audio=ref, ref_text=d.get("ref_text") or None,
                         language=d.get("language", "ar"), num_step=int(d.get("num_step", 32)))
        pcm = (np.clip(w, -1, 1) * 32767).astype("int16").tobytes()
        b = io.BytesIO(); x = wave.open(b, "wb"); x.setnchannels(1); x.setsampwidth(2)
        x.setframerate(T.sampling_rate); x.writeframes(pcm); x.close()
        return {"wav_b64": base64.b64encode(b.getvalue()).decode(), "sr": T.sampling_rate}
    except Exception as e:
        import traceback
        return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1200:]}
@app.get("/health")
def health():
    return {"ok": True}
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
    env = dict(os.environ, SAWTI_KEY=KEY)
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
