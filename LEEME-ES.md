# OpenUltron · Español de Colombia

Adaptación de [OpenUltron](https://github.com/codeWithNitish01/OpenUltron/tree/f59dc67387591a31fbcd08498d7bd13e64cebc96) con dos formas de inicio. La rama adaptacion/es-CO conserva LICENSE, NOTICE, el motor gráfico WebGL2, la esfera clásica, los anillos y los estilos del proyecto. Para la conversación privada reutiliza esos componentes en un panel reducido.

## Inicio privado en Windows 10 u 11

Descarga el ZIP de esta rama y extráelo. Necesitas Python 3.12 con uv, Node.js 22 o superior y Ollama. Abre PowerShell en la carpeta que contiene este archivo. No necesitas permisos de administrador. La instalación inicial descarga paquetes y modelos de internet.

```powershell
uv venv --python 3.12
uv pip install --python .venv/Scripts/python.exe httpx "faster-whisper>=1.2,<2" "av>=11,<19"
npm ci --prefix frontend --ignore-scripts
ollama pull qwen3.5:9b
.\.venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

Con Ollama iniciado, abre **Start Ultron.cmd**. Mantén la consola abierta. Para apagar el servidor, pulsa Ctrl+C en ella. Puedes probar el chat sin descargar Whisper si omites el último comando. Para comprobar el uso real de tu Arc B580, ejecuta `ollama ps` después de una respuesta.

- Pulsa la esfera para dictar. Vuelve a pulsarla para terminar. Revisa el texto antes de enviarlo. El límite es de 30 segundos. Esc cancela el dictado o deja de mostrar la respuesta en curso.
- El micrófono y la lectura en voz alta se inician apagados. Para activar la voz, instala una voz de español de Windows que tu navegador identifique como local.
- El panel usa un puerto temporal en 127.0.0.1 y solo consulta a Ollama en 127.0.0.1:11434 con qwen3.5:9b. No cambia a un proveedor externo si falla. El historial del panel permanece en memoria. Borrar chat limpia la vista y el contexto, sin borrar registros independientes del sistema operativo, navegador u Ollama.
- Sin sincronización, cámara, Pilot, correo, integraciones, acciones de escritorio ni palabra de activación permanente. Para mayor aislamiento, después de instalar prueba desconectado de internet y sin extensiones del navegador.

## Panel completo opcional con acceso a servicios externos

La guía original de abajo corresponde a la edición conectada. Para abrirla, instala sus dependencias con uv y npm según README.md y ejecuta `.\.venv\Scripts\python.exe -m ultron.ultron_desktop --open` en lugar del acceso privado. El panel completo y el proceso de bandeja pueden usar proveedores externos, registrar actividad y manejar archivos. No los abras en paralelo si buscas privacidad. No configures su inicio automático.

Esta edición incluye traducción parcial del panel, palabras de activación, voz, confirmaciones y órdenes rápidas como «abre la calculadora», «sube el volumen» y «qué hora es». Algunos menús, el tutorial y las respuestas de herramientas siguen en inglés. Puedes seleccionar Español (Colombia) en Ajustes si tenías preferencias guardadas. El servicio de voz en línea es opcional.

Pruebas de idioma con `python tests/test_es_co_local.py`. Falta validar audio físico, voces de Windows y rendimiento de la GPU en el equipo de destino.
