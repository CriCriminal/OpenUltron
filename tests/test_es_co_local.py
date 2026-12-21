"""Pruebas aisladas sin micrófono, servicios de red ni control del equipo."""

import ast
import re
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "src" / "ultron"


def rules(filename, names):
    tree = ast.parse((ROOT / filename).read_text(encoding="utf-8"))
    nodes = [
        n
        for n in tree.body
        if (isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") in names)
        or (isinstance(n, ast.FunctionDef) and n.name in names)
    ]
    scope = {"re": re, "datetime": datetime, "_INSTANT": []}
    exec(compile(ast.Module(nodes, type_ignores=[]), filename, "exec"), scope)
    return scope


class SpanishTests(unittest.TestCase):
    def test_wake(self):
        d = rules("ultron_desktop.py", {"_ULTRON", "_WAKE_PREFIX", "_STOP"})
        for prefix in ("Oye Ultrón, ", "Hola Ultron ", "Ultrón, "):
            self.assertEqual(
                d["_WAKE_PREFIX"].sub("", prefix + "abre la calculadora"),
                "abre la calculadora",
            )
        self.assertTrue(d["_STOP"].match("¡Detente!"))
        self.assertFalse(d["_STOP"].match("para el viernes"))

    def test_confirmation(self):
        d = rules("server/ultron_brain.py", {"_YES", "_NO"})
        for s in ("Sí.", "Confirmo", "Sí, por favor", "yes"):
            self.assertTrue(d["_YES"].match(s), s)
        for s in ("si", "sí, pero espera", "no confirmo", "sí y borra todo", "¿sí?"):
            self.assertFalse(d["_YES"].match(s), s)
        self.assertTrue(d["_NO"].match("Cancelar"))

    def test_clock(self):
        instant = rules("server/ultron_brain.py", {"_instant", "_FILLER"})["_instant"]
        self.assertTrue(instant("test", "¿Qué hora es?").startswith("Hora local"))
        self.assertTrue(instant("test", "¿Qué día es hoy?").startswith("Hoy es"))
        self.assertIsNone(instant("test", "¿Qué hora es en Londres?"))


if __name__ == "__main__":
    unittest.main()
