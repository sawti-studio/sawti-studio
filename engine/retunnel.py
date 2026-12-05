"""Keep a public tunnel to the local engine alive, and keep the studio pointed at it.

Starts cloudflared (or an account-free ssh tunnel), registers the URL with the
Worker, then checks the engine through the public URL every minute. On failure it
opens a new tunnel and registers again, so the site recovers without anyone
touching the notebook. Runs until the cell is stopped.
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
LOCAL = "http://localhost:8000/health"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def get(url, timeout=20):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.read().decode()[:200]
    except Exception as e:
        return None


def register(url):
    try:
        req = urllib.request.Request(
            WORKER + "/api/engine/url",
            data=json.dumps({"url": url}).encode(),
            headers={"content-type": "application/json", "x-engine-key": KEY},
        )
        log("REGISTER", urllib.request.urlopen(req, timeout=25).read().decode()[:150])
    except Exception as e:
        log("REGISTER FAILED", e)


def start_cloudflared(seconds=40):
    if not os.path.exists("./cf"):
        subprocess.run(
            "wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/"
            "cloudflared-linux-amd64 -O /tmp/cf.new && mv /tmp/cf.new ./cf && chmod +x ./cf",
            shell=True,
        )
    subprocess.run("pkill -f 'cf tunnel' ; rm -f tunnel3.log", shell=True)
    subprocess.Popen(
        "nohup ./cf tunnel --url http://localhost:8000 --no-autoupdate > tunnel3.log 2>&1 &",
        shell=True,
    )
    for _ in range(max(1, seconds // 2)):
        time.sleep(2)
        try:
            m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", open("tunnel3.log").read())
        except Exception:
            continue
        if m:
            return m.group(0)
    return None


def start_ssh(seconds=80):
    subprocess.run("pkill -f 'localhost.run' ; rm -f lh3.log", shell=True)
    subprocess.Popen(
        "nohup ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "
        "-o ServerAliveInterval=30 -R 80:localhost:8000 nokey@localhost.run > lh3.log 2>&1 &",
        shell=True,
    )
    for _ in range(max(1, seconds // 2)):
        time.sleep(2)
        try:
            m = re.search(r"https://[a-z0-9-]+\.(?:lhr\.life|localhost\.run)", open("lh3.log").read())
        except Exception:
            continue
        if m:
            return m.group(0)
    return None


def open_tunnel():
    url = start_cloudflared(40) or start_ssh(80)
    if not url:
        log("NO TUNNEL - check tunnel3.log and lh3.log")
        return None
    log("TUNNEL", url)
    register(url)
    return url


url = open_tunnel()
if not url:
    sys.exit(1)
log("local", get(LOCAL, 10), "public", get(url + "/health", 25))

while True:
    time.sleep(60)
    if get(LOCAL, 10) is None:
        log("ENGINE PROCESS IS DOWN - rerun cell 2 (uvicorn died)")
    if get(url + "/health", 25) is None:
        log("tunnel lost, reopening")
        url = open_tunnel() or url
        log("public", get(url + "/health", 25))
