FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/data/hf \
    TRANSFORMERS_CACHE=/data/hf

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg git build-essential ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu

RUN pip install git+https://github.com/k2-fsa/OmniVoice.git \
 && pip install "voicetut-tts @ git+https://github.com/MohammedAly22/VoiceTuT-TTS.git@44cba00cd3ddb04b5213353e19e960045e332da7" \
 && pip install fastapi uvicorn soundfile numpy

# The VoiceTuT package imports torch.nn through a module that does not, and
# transformers' pipeline_parallel module fails on import without it.
RUN python - <<'PY'
import glob
for p in glob.glob("/usr/local/lib/python3*/site-packages/transformers/distributed/pipeline_parallel.py"):
    s = open(p).read()
    if "import torch.nn as nn" not in s:
        open(p, "w").write("import torch.nn as nn\n" + s)
PY

COPY app.py /app/app.py
WORKDIR /app
EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
