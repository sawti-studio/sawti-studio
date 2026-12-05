"""Prepend `import torch.nn as nn` to transformers' pipeline_parallel module.

VoiceTut-TTS relies on that name being present in that file; without the patch
the import fails. The Colab notebook applies the same fix by hand.
"""
import glob

done = []
for p in glob.glob("/usr/local/lib/python3*/site-packages/transformers/distributed/pipeline_parallel.py") + glob.glob(
    "/usr/local/lib/python3*/dist-packages/transformers/distributed/pipeline_parallel.py"
):
    s = open(p).read()
    if "import torch.nn as nn" not in s:
        open(p, "w").write("import torch.nn as nn\n" + s)
        done.append(p)
print("patched:", done)
