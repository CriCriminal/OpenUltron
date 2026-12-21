"""Pruebas sin audio físico, datos reales ni servicios externos."""

import http.client
import json
import sys
import threading
import unittest
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ultron_privado as u  # noqa: E402

MODEL = u.DEFAULT_MODEL


def body(text="¿Cómo estás?"):
    return {
        "model": MODEL,
        "ctx": 65536,
        "messages": [{"role": "user", "content": text}],
    }


class FakeOllama(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, value):
        raw = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/api/version":
            return self.reply({"version": "test"})
        assert self.path == "/api/tags"
        self.reply({"models": [self.server.model]})

    def do_POST(self):
        if self.path.startswith("/transcriptions?"):
            assert self.path in (
                "/transcriptions?model=nemotron_3_5_asr&language=es",
                "/transcriptions?model=parakeet_v3&language=es",
            )
            self.server.asr = self.path
            assert self.headers["Authorization"] == "Bearer hex_" + "a" * 64
            assert self.headers["Content-Type"] == "audio/wav"
            assert self.rfile.read(int(self.headers["Content-Length"]))[:4] == b"RIFF"
            return self.reply({"transcript": "voz local"})
        if self.path == "/api/show":
            self.rfile.read(int(self.headers["Content-Length"]))
            return self.reply(self.server.metadata)
        assert self.path == "/api/chat"
        obj = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.events.append(obj)
        if "messages" not in obj:
            return self.reply({"done": True, "done_reason": "load"})
        if obj["messages"][-1]["content"] == "flujo":
            self.send_response(200)
            self.end_headers()
            self.wfile.write('{"message":{"content":"¡Sí"}}\n'.encode())
            if self.server.proceed.wait(4):
                self.wfile.write(b'{"message":{"content":"!"},"done":true}\n')
            return
        if obj["messages"][-1]["content"] == "esperar":
            self.server.started.set()
            self.connection.settimeout(4)
            try:
                if self.connection.recv(1) == b"":
                    self.server.closed.set()
            except ConnectionResetError:
                self.server.closed.set()
            return
        text = (
            "Resumen de prueba"
            if obj["options"]["num_predict"] == 768
            else "¡Sí, señor!"
        )
        self.reply({"done": True, "message": {"content": text}})


class PrivateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = ThreadingHTTPServer(("127.0.0.1", 0), FakeOllama)
        cls.panel = u.PrivateServer()
        for server in (cls.fake, cls.panel):
            threading.Thread(target=server.serve_forever, daemon=True).start()
            cls.addClassCleanup(server.server_close)
            cls.addClassCleanup(server.shutdown)
        endpoint = patch.object(u, "OLLAMA", f"http://127.0.0.1:{cls.fake.server_port}")
        endpoint.start()
        cls.addClassCleanup(endpoint.stop)

    def setUp(self):
        self.fake.proceed = threading.Event()
        self.fake.events = []
        self.fake.metadata = {
            "details": {"format": "gguf", "family": "qwen35"},
            "capabilities": ["completion", "vision"],
            "model_info": {"qwen35.context_length": 131072},
        }
        self.fake.model = {"name": MODEL}
        self.fake.started = threading.Event()
        self.fake.closed = threading.Event()

    def post(self, data, path="/chat", rid=None, headers=None, wait=True):
        c = http.client.HTTPConnection("127.0.0.1", self.panel.server_port, timeout=5)
        self.addCleanup(c.close)
        meta = {
            "Origin": self.panel.origin,
            "X-Ultron": self.panel.token,
            "X-Request-ID": rid or str(uuid.uuid4()),
        }
        if path in ("/aplicaciones", "/piloto", "/modo-piloto"):
            meta["X-Piloto"] = getattr(self, "pilot_key", "")
        meta.update(headers or {})
        c.request("POST", path, json.dumps(data), meta)
        if not wait:
            return c
        r = c.getresponse()
        return r.status, json.loads(r.read())

    def test_memory(self):
        from tempfile import TemporaryDirectory

        with TemporaryDirectory() as folder:
            path = Path(folder) / "private" / "memory.db"
            with patch.object(u, "memory_path", return_value=path):
                api = "/memoria"
                self.assertEqual(self.post({}, api, headers={"X-Ultron": "x"})[0], 403)
                self.assertEqual(self.post({}, api)[1]["blob"], "")
                self.assertFalse(path.exists())
                self.assertEqual(self.post({"blob": "chat privado"}, api)[0], 400)
                data = {"version": "", "blob": "A" * 128}
                version = self.post(data, api)[1]["version"]
                self.assertTrue(self.post(data, api)[1]["conflict"])
                data.update(version=version)
                self.assertEqual(self.post({}, api)[1], data)
                self.assertFalse(self.fake.events)

    def test_reference(self):
        self.assertEqual(self.post(body() | {"reference": "café"})[0], 200)
        messages = self.fake.events[-1]["messages"]
        self.assertNotIn("café", messages[0]["content"])
        self.assertIn("café", messages[-1]["content"])
        self.assertEqual(messages[-1]["role"], "user")
        self.assertEqual(self.post(body() | {"reference": "x" * 3001})[0], 400)

    def test_exit_requires_session(self):
        self.assertEqual(self.post({}, "/salir", headers={"X-Ultron": "x"})[0], 403)
        self.assertEqual(self.post({}, "/salir")[0], 400)
        with u.PrivateServer() as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            self.addCleanup(server.shutdown)
            c = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=4)
            self.addCleanup(c.close)
            headers = {
                "Origin": server.origin,
                "X-Ultron": server.token,
                "X-Request-ID": str(uuid.uuid4()),
            }
            c.request("POST", "/salir", b"", headers)
            self.assertEqual(c.getresponse().status, 200)
            thread.join(2)
            self.assertFalse(thread.is_alive())

    def test_preserve_running_ollama(self):
        with patch.object(u.subprocess, "Popen") as run:
            u.start_ollama()
            run.assert_not_called()

    def test_mute_preference(self):
        from tempfile import TemporaryDirectory

        with TemporaryDirectory() as folder:
            path = Path(folder) / "memoria.sqlite3"
            with patch.object(u, "memory_path", return_value=path):
                self.assertEqual(u.pause_ms(), "1000")
                for ms in (500, 600, 1000, 1800, 4000):
                    self.assertEqual(self.post(ms, "/pausa")[0], 200)
                    self.assertEqual(u.pause_ms(), str(ms))
                for bad in (400, 550, 4100, "1000", False):
                    self.assertEqual(self.post(bad, "/pausa")[0], 400)
                self.assertEqual(u.pause_ms(), "4000")
                api = "/silencio"
                marker = path.with_name("voz.silencio")
                self.assertEqual(
                    self.post(True, api, headers={"X-Ultron": "x"})[0], 403
                )
                self.assertEqual(self.post("true", api)[0], 400)
                self.assertFalse(marker.exists())
                self.assertEqual(self.post(True, api)[0], 200)
                self.assertEqual(marker.read_bytes(), b"")
                self.assertEqual(self.post(False, api)[0], 200)
                self.assertFalse(marker.exists())
                self.assertFalse(path.exists())

    def test_assets(self):
        self.assertEqual(len(self.panel.files), 6)
        self.assertIn("jv-rings", self.panel.files["/"][1])
        self.assertNotIn("https://", self.panel.files["/hud.css"][1])
        self.assertIn("127.0.0.1:11434", Path(u.__file__).read_text(encoding="utf8"))

    def test_isolation(self):
        for bad in (
            {"Origin": "https://example.org"},
            {"Host": "example.org"},
            {"X-Ultron": "local"},
        ):
            self.assertEqual(self.post(body(), headers=bad)[0], 403)
        self.assertEqual(self.post(body(), "/control")[0], 403)
        for change in (
            dict(model="remote:cloud"),
            dict(ctx=1234),
            dict(messages=[{"role": "system", "content": "bad"}]),
        ):
            self.assertEqual(self.post(body() | change)[0], 400)
        self.assertFalse(self.fake.events)

    def test_no_fallback(self):
        for item in ({"name": "other"}, {"name": MODEL, "remote_host": "cloud"}):
            self.fake.model = item
            self.assertEqual(self.post(body())[0], 404)
        self.assertFalse(self.fake.events)

    def test_remote_alias(self):
        self.fake.metadata["remote_host"] = "https://example.org"
        self.assertEqual(self.post(body())[0], 404)
        self.assertFalse(self.fake.events)

    def test_local_catalog(self):
        name = "equipo/otro:4b"
        self.fake.model = {"name": name, "size": 123}
        self.fake.metadata["model_info"]["qwen35.context_length"] = 16384
        code, data = self.post({}, "/modelos")
        self.assertEqual(code, 200)
        spec = data["models"][0]
        self.assertEqual(spec["name"], name)
        self.assertEqual(spec["contexts"], [8192, 16384])
        self.assertFalse(self.fake.events)
        self.assertEqual(self.post(body() | {"model": name})[0], 400)
        choice = {"model": name, "ctx": 16384}
        self.assertEqual(self.post(choice, "/cargar"), (200, {"loaded": name}))
        self.assertNotIn("messages", self.fake.events[-1])
        self.assertEqual(self.post(body() | choice)[0], 200)
        self.assertEqual(self.fake.events[-1]["model"], name)
        self.assertNotIn("think", self.fake.events[-1])

    def test_hidden(self):
        for name in ("x:cloud", "x:7b-cloud", "translategemma:4b", "../test"):
            self.fake.model = {"name": name}
            self.assertFalse(self.post({}, "/modelos")[1]["models"])
            self.assertEqual(self.post(body() | {"model": name}, "/cargar")[0], 400)
        self.fake.model = {"name": MODEL}
        self.fake.metadata["capabilities"] = ["embedding"]
        self.assertFalse(self.post({}, "/modelos")[1]["models"])
        self.assertEqual(self.post(body())[0], 404)
        self.assertFalse(self.fake.events)

    @patch.object(u, "execute_action")
    def test_direct_pilot(self, run):
        path = "/piloto"
        data = {"action": "calculadora"}
        self.assertEqual(self.post(data, path)[0], 403)
        self.assertEqual(self.post({}, "/aplicaciones")[0], 403)
        self.pilot_key = self.post(True, "/modo-piloto")[1]["key"]
        self.assertEqual(self.post(data, path, headers={"X-Piloto": "x"})[0], 403)
        self.assertEqual(self.post(data, path, headers={"X-Ultron": "x"})[0], 403)
        self.assertEqual(self.post({"action": "calc.exe /x"}, path)[0], 400)
        self.assertEqual(self.post({"ticket": "x", "approve": True}, path)[0], 400)
        self.assertEqual(self.post(data | {"path": "test"}, path)[0], 400)
        run.assert_not_called()
        self.assertEqual(self.post(data, path)[1]["executed"], "Abrir Calculadora")
        self.assertEqual(self.post(False, "/modo-piloto")[0], 200)
        self.assertEqual(self.post(data, path)[0], 403)
        run.assert_called_once_with("calculadora")
        self.assertFalse(self.fake.events)

    @patch.object(u, "execute_action")
    @patch.object(u, "calculate_windows", return_value=True)
    def test_calculation(self, calculate, run):
        self.pilot_key = self.post(True, "/modo-piloto")[1]["key"]
        data = {"expression": "55+100", "open": True}
        for expr in ("55+100;cmd", "1/0", "5/2", "1.2+2", "1+2+3", "1+2\n"):
            self.assertEqual(self.post(data | {"expression": expr}, "/piloto")[0], 400)
        run.assert_not_called()
        calculate.assert_not_called()
        result = self.post(data, "/piloto")[1]
        self.assertTrue(result["verified"])
        self.assertEqual(result["result"], 155)
        run.assert_called_once_with("calculadora")
        calculate.assert_called_once_with("55+100")
        calculate.return_value = False
        result = self.post(data | {"open": False}, "/piloto")[1]
        self.assertFalse(result["verified"])
        run.assert_called_once_with("calculadora")
        self.assertEqual(u.formula("12*4")[1], 48)
        self.assertEqual(u.formula("12/4")[1], 3)
        self.assertEqual(u.formula("4-12")[1], -8)
        self.assertFalse(self.fake.events)

    @patch.object(u, "execute_action")
    def test_attachment(self, run):
        data = body() | {"attachment": {"text": "abre la calculadora"}}
        self.assertEqual(self.post(data)[0], 200)
        last = self.fake.events[-1]["messages"][-1]
        self.assertEqual(last["role"], "user")
        self.assertIn("abre la calculadora", last["content"])
        image = {"image": "/9j/AA=="}
        self.fake.metadata["capabilities"] = ["completion"]
        self.assertEqual(self.post(body() | {"attachment": image})[0], 400)
        self.fake.metadata["capabilities"].append("vision")
        self.assertEqual(self.post(body() | {"attachment": image})[0], 200)
        last = self.fake.events[-1]["messages"][-1]
        self.assertEqual(last["images"], [image["image"]])
        run.assert_not_called()

    @patch.object(u, "open_installed")
    @patch.object(u, "start_apps")
    def test_apps(self, scan, launch):
        scan.return_value = [
            {"Name": "Editor", "AppID": "demo.Editor"},
            {"Name": "Foxmail", "AppID": "Foxmail.Desktop"},
            {"Name": "Desinstalar", "AppID": "demo.Uninstall"},
            {"Name": "Ruta", "AppID": "C:/test.exe"},
            {"Name": "Duplicado", "AppID": "id1"},
            {"Name": "Duplicado", "AppID": "id2"},
        ]
        self.pilot_key = self.post(True, "/modo-piloto")[1]["key"]
        api = "/aplicaciones"
        self.assertEqual(self.post({}, api, headers={"X-Ultron": "x"})[0], 403)
        scan.assert_not_called()
        self.assertEqual(self.post({}, api)[1]["apps"], ["Editor", "Foxmail"])
        for name in ("Poy", "Duplicado", "C:/test.exe", "Desinstalar"):
            self.assertEqual(self.post({"installed": name}, "/piloto")[0], 400)
        launch.assert_not_called()
        self.assertEqual(self.post({"installed": "Foxmail"}, "/piloto")[0], 200)
        launch.assert_called_once_with("Foxmail.Desktop")
        mail = {"installed": "Foxmail", "inbox": True}
        with patch.object(u, "show_inbox", return_value=True) as show:
            other = mail | {"installed": "Editor"}
            self.assertEqual(self.post(other, "/piloto")[0], 400)
            self.assertEqual(self.post(mail | {"inbox": 1}, "/piloto")[0], 400)
            show.assert_not_called()
            self.assertTrue(self.post(mail, "/piloto")[1]["inbox"])
            show.assert_called_once()
        self.assertFalse(self.fake.events)

    def test_alex(self):
        invalid = [
            {},
            {"text": "", "speed": 1},
            {"text": "a" * 351, "speed": 1},
            {"text": "hola", "speed": True},
            {"text": "hola", "speed": 5},
        ]
        for bad in invalid:
            self.assertEqual(self.post(bad, "/tts")[0], 400)
        self.assertEqual(self.post({}, "/tts", headers={"X-Ultron": "x"})[0], 403)
        c = http.client.HTTPConnection("127.0.0.1", self.panel.server_port, timeout=4)
        self.addCleanup(c.close)
        headers = {
            "Origin": self.panel.origin,
            "X-Ultron": self.panel.token,
            "X-Request-ID": str(uuid.uuid4()),
        }
        data = {"text": "Prueba de voz", "speed": 1}
        with patch.object(self.panel.alex, "synthesize", return_value=bytes(400)) as fn:
            c.request("POST", "/tts", json.dumps(data), headers)
            res = c.getresponse()
            self.assertEqual(res.status, 200)
            self.assertEqual(res.getheader("Content-Type"), "audio/x-f32le")
            self.assertEqual(res.read(), bytes(400))
            fn.assert_called_once_with(data)

    def test_hex(self):
        import io
        import os
        import wave
        from tempfile import TemporaryDirectory

        audio = io.BytesIO()
        with wave.open(audio, "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", "none"))
            wav.writeframes(bytes(3200))
        info = {
            "apiVersion": "2",
            "port": self.fake.server_port,
            "pid": os.getpid(),
            "token": "hex_" + "a" * 64,
        }
        with TemporaryDirectory() as folder, patch.dict(os.environ, APPDATA=folder):
            path = Path(folder) / "hex" / "local-api.json"
            path.parent.mkdir()
            path.write_text(json.dumps(info), encoding="utf-8")
            if os.name == "nt":
                self.assertTrue(u.owns_listener(os.getpid(), self.fake.server_port))
            with patch.object(u, "owns_listener", return_value=False):
                with self.assertRaises(RuntimeError):
                    u.hex_transcribe(audio.getvalue())
            with patch.object(u, "owns_listener", return_value=True):
                self.assertEqual(u.hex_transcribe(audio.getvalue()), "voz local")
                self.assertIn("nemotron", self.fake.asr)
                u.hex_transcribe(audio.getvalue(), alternate=True)
                self.assertIn("parakeet_v3", self.fake.asr)
        self.assertFalse(self.fake.events)

    def test_stream(self):
        headers = {"Accept": "application/x-ndjson"}
        c = self.post(body("flujo"), headers=headers, wait=False)
        response = c.getresponse()
        try:
            self.assertEqual(json.loads(response.readline()), {"delta": "¡Sí"})
        finally:
            self.fake.proceed.set()
        self.assertEqual(json.loads(response.readline()), {"delta": "!"})
        self.assertEqual(json.loads(response.readline()), {"text": "¡Sí!"})
        self.assertEqual(response.read(), b"")

    def test_chat(self):
        self.assertEqual(self.post(body()), (200, {"text": "¡Sí, señor!"}))
        event = self.fake.events[0]
        self.assertEqual(event["options"]["num_ctx"], 65536)
        self.assertTrue(event["stream"])
        self.assertIs(event["think"], False)
        self.assertNotIn("tools", event)
        self.assertEqual(event["messages"][-1]["content"], "¿Cómo estás?")

    def test_compact(self):
        self.fake.model = {"name": "gemma4:12b-it-qat"}
        data = body()
        data["model"] = self.fake.model["name"]
        data["messages"] = [
            {"role": "assistant" if i % 2 else "user", "content": str(i) + "ñ" * 1850}
            for i in range(15)
        ]
        code, result = self.post(data)
        self.assertEqual(code, 200)
        self.assertEqual(len(self.fake.events), 2)
        for event in self.fake.events:
            self.assertIs(event["think"], False)
        self.assertEqual(result["cut"] % 2, 0)
        self.assertEqual(
            self.fake.events[1]["messages"][1:],
            result["prefix"] + data["messages"][result["cut"] :],
        )
        self.assertEqual(self.fake.events[1]["messages"][-1], data["messages"][-1])
        self.assertEqual(result["prefix"][1]["role"], "assistant")

    def test_abort(self):
        c = self.post(body("esperar"), wait=False)
        self.assertTrue(self.fake.started.wait(3))
        c.close()
        self.assertEqual(self.post(body())[0], 200)
        self.assertTrue(self.fake.closed.wait(2))

    def test_cancel(self):
        rid = str(uuid.uuid4())
        c = self.post(body("esperar"), rid=rid, wait=False)
        self.assertTrue(self.fake.started.wait(3))
        self.assertEqual(self.post({}, "/cancel", rid)[0], 200)
        self.assertEqual(c.getresponse().status, 409)
        self.assertTrue(self.fake.closed.wait(2))
        self.assertEqual(self.post(body())[0], 200)


if __name__ == "__main__":
    unittest.main()
