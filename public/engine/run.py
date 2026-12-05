import os, re, subprocess, sys, glob, time, json, urllib.request

KEY = os.environ["SAWTI_KEY"]
WORKER = os.environ.get("SAWTI_WORKER", "https://vela-voice-studio.0exjcf.workers.dev")

SRV = r'''
import base64, io, os, subprocess, tempfile, wave
import numpy as np
from fastapi import FastAPI, Request
from voicetut_tts import VoiceTutTTS
app = FastAPI()
T = None

def _lang(v):
    """The model is Egyptian-first: its own language id is arz. Anything Arabic
    that arrives as ar/ar-EG is mapped to arz, English to en."""
    v = (v or "arz").strip().lower()
    if v in ("ar", "ar-eg", "arz", "ar_eg", ""): return "arz"
    if v.startswith("en"): return "en"
    return v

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
            T = VoiceTutTTS.from_pretrained("mohammedaly22/VoiceTut-TTS", device="cuda", dtype="float16")
        kw = {}
        # speed, guidance and step count are model parameters, so they are passed
        # straight through instead of being ignored.
        try: kw["speed"] = float(d.get("speed") or 1.0)
        except Exception: kw["speed"] = 1.0
        try: kw["guidance_scale"] = float(d.get("guidance_scale") or 0) or None
        except Exception: kw["guidance_scale"] = None
        if kw["guidance_scale"] is None: kw.pop("guidance_scale")
        w = T.synthesize(d["text"], ref_audio=ref, ref_text=d.get("ref_text") or None,
                         language=_lang(d.get("language")),
                         num_step=int(d.get("num_step", 32)), **kw)
        pcm = (np.clip(w, -1, 1) * 32767).astype("int16").tobytes()
        b = io.BytesIO(); x = wave.open(b, "wb"); x.setnchannels(1); x.setsampwidth(2)
        x.setframerate(T.sampling_rate); x.writeframes(pcm); x.close()
        return {"wav_b64": base64.b64encode(b.getvalue()).decode(), "sr": T.sampling_rate,
                "speed": kw.get("speed", 1.0), "num_step": int(d.get("num_step", 32))}
    except Exception as e:
        import traceback
        return {"error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-1200:]}

@app.get("/health")
def health():
    return {"ok": True, "model": "loaded" if T is not None else "cold"}
'''

def sh(cmd):
    print("+", cmd[:90])
    subprocess.run(cmd, shell=True)

sh("pip -q install torch torchaudio --index-url https://download.pytorch.org/whl/cu121")
sh("pip -q install git+https://github.com/k2-fsa/OmniVoice.git")
sh('pip -q install "voicetut-tts @ git+https://github.com/MohammedAly22/VoiceTuT-TTS.git@44cba00cd3ddb04b5213353e19e960045e332da7"')
sh("pip -q install fastapi uvicorn soundfile")

for p in glob.glob("/usr/local/lib/python3*/dist-packages/transformers/distributed/pipeline_parallel.py"):
    s = open(p).read()
    if "import torch.nn as nn" not in s:
        open(p, "w").write("import torch.nn as nn\n" + s)
print(subprocess.run([sys.executable, "-c", "import omnivoice, voicetut_tts; print('imports ok')"],
                     capture_output=True, text=True).stdout.strip())

open("srv.py", "w").write(SRV)
env = dict(os.environ, SAWTI_KEY=KEY)
subprocess.Popen([sys.executable, "-m", "uvicorn", "srv:app", "--host", "0.0.0.0", "--port", "8000"], env=env,
                 stdout=open("uv.log", "w"), stderr=subprocess.STDOUT)

# cloudflared: download to a temp name, move it into place, then run it.
# Downloading straight onto ./cf and running it in the same breath fails with
# "Text file busy" because the file is still open for writing.
sh("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /tmp/cf.new")
sh("mv /tmp/cf.new ./cf")
sh("chmod +x ./cf")
os.system("nohup ./cf tunnel --url http://localhost:8000 --no-autoupdate > tunnel.log 2>&1 &")

url = None
for _ in range(45):
    time.sleep(2)
    try:
        log = open("tunnel.log").read()
    except Exception:
        continue
    m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", log)
    if m:
        url = m.group(0)
        break

if not url:
    print("NO TUNNEL URL YET — check tunnel.log")
    sys.exit(1)

open("url.txt", "w").write(url)
print("TUNNEL", url)

# tell the studio where the engine is, so the URL survives restarts without
# anyone editing a secret by hand
try:
    body = json.dumps({"url": url}).encode()
    req = urllib.request.Request(WORKER + "/api/engine/url", data=body,
                                 headers={"content-type": "application/json", "x-engine-key": KEY})
    print("REGISTER", urllib.request.urlopen(req, timeout=25).read().decode()[:200])
except Exception as e:
    print("REGISTER FAILED", e)

print(subprocess.run("curl -s localhost:8000/health", shell=True, capture_output=True, text=True).stdout)
