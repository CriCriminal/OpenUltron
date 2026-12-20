"""Panel local de OpenUltron. No inicia los agentes ni lee claves de la edición conectada."""
import io
import json
import os
import re
import subprocess
import tempfile
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent
MODEL = "qwen3.5:9b"
LOCK = threading.Lock()
whisper = None


def answer(history):
    if not isinstance(history, list) or not 1 <= len(history) <= 12:
        raise ValueError
    messages = [{"role": "system", "content": "Eres Ultrón. Responde en español de Colombia, con claridad y brevedad. En este modo privado no tienes acceso a internet, archivos ni control del equipo."}]
    for item in history:
        if not isinstance(item, dict) or item.get("role") not in ("user", "assistant"):
            raise ValueError
        text = item.get("content")
        if not isinstance(text, str) or len(text) > 8192:
            raise ValueError
        messages.append({"role": item["role"], "content": text})
    with httpx.Client(trust_env=False, follow_redirects=False, timeout=150) as client:
        response = client.post("http://127.0.0.1:11434/api/chat", json={
            "model": MODEL, "messages": messages, "stream": False, "think": False,
            "options": {"num_ctx": 8192, "num_predict": 600},
        })
        response.raise_for_status()
        return response.json()["message"]["content"]


def transcribe(audio):
    global whisper
    from faster_whisper import WhisperModel
    if whisper is None:
        whisper = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True)
    segments, _ = whisper.transcribe(io.BytesIO(audio), language="es", vad_filter=True)
    return " ".join(s.text.strip() for s in segments)


def assets():
    page = (ROOT / "frontend/src/pages/UltronPage.tsx").read_text(encoding="utf8")
    css = page.split("const CSS = `", 1)[1].split("`", 1)[0]
    svg = re.search(r'<svg [^>]*className="jv-rings".*?</svg>', page, re.S)[0]
    svg = svg.replace("className", "class").replace("strokeWidth", "stroke-width").replace("strokeDasharray", "stroke-dasharray")
    html = (ROOT / "privado.html").read_text(encoding="utf8").replace("<!--rings-->", svg)
    files = {"/": ("text/html", html), "/hud.css": ("text/css", css),
             "/privado.js": ("text/javascript", (ROOT / "privado.js").read_text(encoding="utf8"))}
    with tempfile.TemporaryDirectory() as out:
        names = ["neuralOrb", "neuralSphere", "orbStates"]
        compiler = ROOT / "frontend/node_modules/.bin" / ("tsc.cmd" if os.name == "nt" else "tsc")
        subprocess.run([str(compiler), "--ignoreConfig", "--target", "es2020", "--module", "esnext",
                        "--skipLibCheck", "--outDir", out, *[f"frontend/src/lib/{n}.ts" for n in names]],
                       cwd=ROOT, check=True)
        for n in names:
            files["/" + n] = ("text/javascript", (Path(out) / (n + ".js")).read_text(encoding="utf8"))
    return files


class Panel(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, status, kind, data):
        raw = data.encode("utf8")
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(raw)

    def allowed(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.allowed() or self.path not in self.server.files:
            return self.send_error(404)
        self.send(200, *self.server.files[self.path])

    def do_POST(self):
        if (not self.allowed() or self.headers.get("Origin") != self.server.origin
                or self.headers.get("X-Ultron") != "local" or self.path not in ("/chat", "/voz")):
            return self.send_error(403)
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or len(size) > 7 or not 0 < int(size) <= 2000000:
            return self.send_error(413)
        if not LOCK.acquire(False):
            return self.send_error(429)
        try:
            data = self.rfile.read(int(size))
            result = answer(json.loads(data)) if self.path == "/chat" else transcribe(data)
        except Exception:
            return self.send(503, "application/json", '{"error":"Servicio local no disponible"}')
        finally:
            LOCK.release()
        self.send(200, "application/json", json.dumps({"text": result}))


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Panel) as server:
        server.files = assets()
        server.origin = f"http://127.0.0.1:{server.server_port}"
        print("Ultrón privado", server.origin, "  |  Ctrl+C para cerrar")
        webbrowser.open(server.origin)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
