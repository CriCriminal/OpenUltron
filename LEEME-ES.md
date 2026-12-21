# Ultrón privado para Windows

Este panel conserva la esfera WebGL, los anillos y el chat en español de Colombia. Abre **Start Ultron.cmd** desde la carpeta extraída. Si no tienes el entorno local, sigue los pasos de preparación. El lanzamiento no instala programas, registra atajos ni modifica Hex.

## Preparación inicial

Usa PowerShell en esta carpeta. Necesitas Python 3.12, Ollama y el modelo instalado. La instalación de paquetes y la descarga inicial de modelos requieren conexión. Si ya existe un entorno compatible, reutilízalo. En un equipo con el lanzador de Python:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install httpx==0.28.1
ollama list
```

Si usas uv, también puedes crear el entorno con `uv venv --python 3.12` e instalar httpx con `uv pip install --python .venv/Scripts/python.exe httpx==0.28.1`. No hace falta instalar Node ni compilar el frontend. Si falta MiMo, puedes obtenerlo con `ollama pull mimo-v2.6:9b-q4_K_M`. Qwen es opcional.

## Uso

1. Inicia Ollama en tu equipo y abre **Start Ultron.cmd**. El panel se abre en el navegador. Mantén la consola abierta y usa Ctrl+C para cerrar el servidor.
2. Elige un modelo de chat local y su contexto. «Actualizar» vuelve a buscar modelos ya instalados en Ollama. «Cargar» permite precalentarlo durante cinco minutos de inactividad sin enviar la conversación. También puedes escribir directamente. Se admiten modelos GGUF locales con capacidad de generación y al menos 8K de contexto. Se excluyen modelos remotos y TranslateGemma, reservado para Hex. El panel no descarga pesos. El tamaño en disco no indica la VRAM necesaria. MiMo se ofrece primero a 64K si está instalado. Reduce el contexto si falta memoria y comprueba el uso de GPU con `ollama ps`.
3. Escribe o dicta con Hex en el campo de texto y revisa el mensaje antes de enviarlo. El botón de la esfera usa una instalación independiente de Whisper local. Puedes prescindir de él si utilizas Hex.
4. Pulsa Esc o Detener para cancelar la consulta. El servidor interrumpe el flujo HTTP específico hacia Ollama. Ollama decide cuándo liberar la carga. No se detienen otros modelos ni se cierra el servicio.
5. «Borrar chat» elimina la conversación y el resumen de esta pestaña. No elimina registros de aplicaciones independientes. Cambiar de modelo conserva la conversación actual.

## Dictado opcional con la esfera

Para usarlo, instala una vez Whisper y sus pesos desde una consola con conexión:

```powershell
.\.venv\Scripts\python.exe -m pip install "faster-whisper>=1.2,<2" "av>=11,<19"
.\.venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

Durante el uso del panel, Whisper requiere pesos locales. Pulsa la esfera para iniciar y terminar el dictado, con un límite de 30 segundos. Esc descarta la captura. Una transcripción ya enviada a Whisper puede seguir procesándose en CPU aunque se descarte el resultado. Para leer respuestas se requiere una voz española que el navegador identifique como local.

## Contexto y privacidad

- El panel conserva el texto en memoria. Cuando el historial supera el 75 % del presupuesto conservador o 1.023 mensajes, el mismo modelo resume intercambios antiguos y conserva los más recientes completos. El presupuesto cuenta bytes UTF-8 más un margen por mensaje, no tokens exactos. Puede compactar antes del límite real. Los resúmenes pueden omitir detalles. Si falla la operación, el historial de contexto anterior permanece intacto.
- El panel escucha en un puerto temporal de 127.0.0.1, valida origen y sesión y solo consulta al servicio local de Ollama en el puerto 11434. No admite una URL elegida por el cliente. Si falta el modelo, no hay sustitución automática. Usa una instalación de Ollama de confianza con pesos locales y sin redirecciones. El navegador, sus extensiones, Hex y Ollama son procesos independientes. Si requieres aislamiento total, verifica el funcionamiento sin conexión.
- El panel no ofrece control del equipo, cámara, captura de pantalla, ejecución de herramientas ni acceso a archivos del usuario. Aunque el modelo elegido admita visión, esta versión solo le envía texto. No se ha instalado Windows-MCP.
- Guarda audios, capturas, bases de datos y credenciales fuera del repositorio. Las exclusiones de Git son una precaución adicional. No protegen archivos ya registrados.
- En el repositorio completo se conserva el código de la edición conectada. Ejecutar `ultron.ultron_desktop` o los instaladores del proyecto original puede habilitar otros servicios y permisos. El acceso privado solo ejecuta `ultron_privado.py`.

## Mantenimiento del fork

El directorio `hud/` contiene una copia estática de los estilos y módulos del proyecto original, bajo la licencia del repositorio. No se extraen recursos del TSX al arrancar. Revisa los cambios visuales por separado al sincronizar con el original. Las automatizaciones heredadas con escritura, publicación o proveedores externos están en `.github/archived-workflows/`, fuera del directorio activo. Revisa permisos y secretos antes de reactivarlas.

Para comprobar el panel desde el repositorio completo ejecuta `python tests/test_privado.py`, `python tests/test_es_co_local.py` y `node tests/panel-privado.mjs`. Estas pruebas usan servicios simulados, sin acceso a tu GPU ni al micrófono.
