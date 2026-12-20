# OpenUltron en español de Colombia

Primera adaptación de [OpenUltron](https://github.com/codeWithNitish01/OpenUltron/tree/f59dc67387591a31fbcd08498d7bd13e64cebc96). Se conservan LICENSE, NOTICE y README.md del proyecto original. La rama de desarrollo es adaptacion/es-CO.

## Prueba en Windows 10 u 11

Extrae el ZIP. Con uv y Node.js 22 o superior, abre PowerShell en la carpeta que contiene este archivo y ejecuta sin privilegios de administrador.

```powershell
uv sync --extra desktop --extra voice --extra ultron-desktop --extra browser
npm ci --prefix frontend
```

Configura el proveedor de IA con la guía README.md. Si prefieres probar Ollama, inicia Ollama y descarga el modelo con `ollama pull qwen3.5:9b`. Para usarlo como respaldo local, ejecuta en la misma ventana lo siguiente.

```powershell
$env:OMNIROUTE_LOCAL_FALLBACK = "qwen3.5:9b"
$env:ULTRON_DISABLE_DESKTOP_CONTROL = "1"
& ".\Start Ultron.cmd"
```

La primera ejecución descarga modelos. El respaldo local no desactiva servicios externos. La voz Gonzalo de Microsoft es en línea. Para voz local, instala una voz española compatible con SAPI y selecciona «Voz local de Windows» en el menú de la bandeja. El panel web tiene su propia configuración. El reconocimiento del navegador puede enviar audio a terceros. Selecciona Whisper local para evitarlo. Si ya tenías preferencias guardadas, selecciona Español (Colombia) en Ajustes.

## Qué probar

Di «Oye Ultrón, ¿qué hora es?» o «Ultrón, ¿qué día es hoy?». Para interrumpir una respuesta prueba «detente». Con control del equipo habilitado, prueba «abre la calculadora» o «sube el volumen». Para acciones pendientes, «confirmo» o «cancelar». Verifica siempre la acción antes de confirmarla.

La aplicación de escritorio usa Whisper tiny y small multilingües. Para reducir consumo, usa ULTRON_DESKTOP_STT=base. Evita modelos con sufijo .en. Las opciones ULTRON_STT_LANGUAGE, ULTRON_REPLY_LANGUAGE y ULTRON_VOICE permiten cambiar el idioma y la voz de escritorio.

Algunos menús, el tutorial, las respuestas de herramientas y comandos de Pilot siguen en inglés. Se quitaron dos registros de transcripción de escritorio. El historial y otros registros del proyecto siguen activos. Prueba sin cuentas sensibles. La validación aislada se ejecuta con `python tests/test_es_co_local.py`. Queda por validar micrófono, síntesis y aplicaciones reales en Windows.
