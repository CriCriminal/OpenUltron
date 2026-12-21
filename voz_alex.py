"""Proceso local de síntesis. Recibe frases por una tubería privada, sin servidor."""

import base64
import json
import os
import sys
from pathlib import Path


def asset(name):
    root = Path.cwd()
    for folder in (root, root / "models", root / "model", root / "assets"):
        path = folder / name
        if path.is_file():
            return str(path)
    raise FileNotFoundError(name)


def main():
    output = sys.stdout.buffer
    sys.stdout = sys.stderr
    os.environ["ONNX_PROVIDER"] = "CPUExecutionProvider"
    import numpy as np
    from kokoro_onnx import Kokoro

    engine = Kokoro(asset("kokoro-v1.0.onnx"), asset("voices-v1.0.bin"))
    if engine.sess.get_providers() != ["CPUExecutionProvider"]:
        raise RuntimeError("Se requiere ONNX Runtime CPU")
    for line in sys.stdin.buffer:
        request = json.loads(line)
        samples, rate = engine.create(
            request["text"], voice="em_alex", speed=request["speed"], lang="es"
        )
        pcm = np.asarray(samples, dtype="<f4").reshape(-1)
        if rate != 24000 or not pcm.size or not np.isfinite(pcm).all():
            raise RuntimeError("Audio no válido")
        output.write(base64.b64encode(pcm.tobytes()) + b"\n")
        output.flush()


if __name__ == "__main__":
    main()
