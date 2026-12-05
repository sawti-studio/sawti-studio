"""Find a free tunnel that actually carries the engine, then keep it alive.

Tries account-free ssh tunnels in order, and for each one checks the PUBLIC url
from this machine (Colab) before believing it:

    localhost.run  ->  pinggy.io  ->  serveo.net  ->  tunnelmole

Only a url that answers /health with 200 is registered with the studio. Then the
script stays running and re-checks every 60 seconds; when the tunnel dies it opens
a new one and registers again, so the site recovers by itself.

    SAWTI_KEY=... python tunnels.py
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
PORT = os.environ.get("PORT", "8000")
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/131.0.0.0 Safari/537.36")


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def http(url, timeout=15):
    try:
        req = urllib.request.Request(url, headers={"user-agent": UA})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()[:200].decode("utf-8", "ignore")
    except Exception as e:
        return None, str(e)[:140]


def start(cmd, logfile):
    open(logfile, "w").close()
    subprocess.Popen(cmd, shell=True, stdout=open(logfile, "w"), stderr=subprocess.STDOUT)


def wait_url(logfile, pattern, seconds=45):
    for _ in range(max(1, seconds // 2)):
        time.sleep(2)
        try:
            m = re.search(pattern, open(logfile).read())
        except Exception:
            continue
        if m:
            return m.group(0)
    return None


def tail(logfile, n=240):
    try:
        return open(logfile).read()[-n:].replace("\n", " | ")
    except Exception:
        return ""


def verify(url, tries=8):
    """A tunnel url is only real once the engine answers through it, from here."""
    code = body = None
    for _ in range(tries):
        code, body = http(url + "/health")
        if code == 200:
            return True
        time.sleep(3)
    log("  url did not answer:", code, body)
    return False


PROVIDERS = [
    ("localhost.run",
     "ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ServerAliveInterval=30 "
     f"-R 80:localhost:{PORT} nokey@localhost.run",
     r"https://[a-z0-9]{6,}\.lhr\.life", "lh.log"),
    ("pinggy.io",
     "ssh -p 443 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "
     f"-R0:localhost:{PORT} a.pinggy.io",
     r"https://[a-z0-9-]+\.(?:pinggy\.link|pinggy\.io|free\.pinggy\.link)", "pinggy.log"),
    ("serveo.net",
     "ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "
     f"-R 80:localhost:{PORT} serveo.net",
     r"https://[a-z0-9-]+\.serveo\.net", "serveo.log"),
]


def tunnelmole():
    subprocess.run("pip -q install tunnelmole", shell=True)
    cmd = f"python -m tunnelmole {PORT}"
    start(cmd, "mole.log")
    return wait_url("mole.log", r"https://[a-z0-9-]+\.(?:tunnelmole\.net|tunnelmole\.com)")


def open_tunnel():
    for name, cmd, pattern, logfile in PROVIDERS:
        log("trying", name)
        start(cmd, logfile)
        url = wait_url(logfile, pattern)
        if not url:
            log(" ", name, "gave no url:", tail(logfile))
            continue
        log(" ", name, "url", url)
        if verify(url):
            log(" ", name, "answers /health 200")
            return url
        log(" ", name, "did not carry the engine")
    log("trying tunnelmole")
    url = tunnelmole()
    if url and verify(url):
        log("  tunnelmole answers /health 200")
        return url
    log("tunnelmole gave no working url:", tail("mole.log"))
    return None


def register(url):
    body = json.dumps({"url": url}).encode()
    try:
        req = urllib.request.Request(
            WORKER + "/api/engine/url", data=body,
            headers={"content-type": "application/json", "x-engine-key": KEY, "user-agent": UA})
        with urllib.request.urlopen(req, timeout=25) as r:
            log("REGISTER", r.read().decode()[:160])
            return True
    except Exception as e:
        log("REGISTER FAILED", e, "- url is", url)
        return False


url = open_tunnel()
if not url:
    log("NO WORKING TUNNEL. ssh egress from this machine is the blocker, not the script.")
    sys.exit(1)
register(url)

while True:
    time.sleep(60)
    if http(url + "/health", 20)[0] == 200:
        continue
    log("tunnel lost, opening a new one")
    new = open_tunnel()
    if new:
        url = new
        register(url)
    else:
        log("could not reopen; retrying in 60s")
