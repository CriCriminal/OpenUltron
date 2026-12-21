# Ultrón privado para Windows

Este panel conserva la esfera WebGL, los anillos y el chat en español de Colombia. Abre **Start Ultron.cmd** desde la carpeta extraída. Si no tienes el entorno local, sigue los pasos de preparación. El lanzamiento no instala programas, registra atajos ni modifica Hex.

## Preparación inicial

Usa PowerShell en esta carpeta. Necesitas Python 3.12 o 3.14, Ollama y el modelo instalado. La instalación de paquetes y la descarga inicial de modelos requieren conexión. Si ya existe un entorno compatible, reutilízalo. En un equipo con el lanzador de Python:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install httpx==0.28.1
ollama list
```

Si usas uv, también puedes crear el entorno con `uv venv --python 3.12` e instalar httpx con `uv pip install --python .venv/Scripts/python.exe httpx==0.28.1`. No hace falta instalar Node ni compilar el frontend. Si ya tienes un modelo compatible, no necesitas descargar otro. Para probar `gemma4:12b-it-qat`, selecciónalo en la lista y comienza con 32K. El panel envía `think: false` en el chat y la compactación para esta etiqueta.

## Acceso desde el escritorio

Una vez preparado el entorno, haz doble clic en **Crear acceso Ultron.cmd**. Crea **Ultrón** en tu escritorio de Windows sin permisos de administrador ni inicio automático. Si mueves la carpeta, elimina el acceso anterior y créalo otra vez.

- Abre **Ultrón** sin OpenCode, GitHub, terminal ni conexión a internet. Conserva la carpeta, Python, el entorno virtual, un navegador y Ollama con los modelos locales. Hex solo se necesita para dictar con ese motor.
- El lanzador reutiliza el servidor de Ultrón o abre uno en un puerto local temporal. Cada pestaña tiene su propio chat. El archivo `%LOCALAPPDATA%\UltronPrivado\panel.lock` registra el puerto, sin credenciales ni conversación.
- Si Ollama no responde, intenta iniciar `%LOCALAPPDATA%\Programs\Ollama\ollama.exe serve` en el puerto local 11434, con la nube desactivada para ese proceso. Si está instalado en otra carpeta, inicia Ollama manualmente y pulsa ↻. No descarga modelos.
- **Salir** detiene el servidor de Ultrón para todas las pestañas. Guarda primero las conversaciones que necesites. Cerrar una pestaña deja el servidor disponible. Ollama queda independiente y Hex sigue intacto.

## Uso

1. Abre **Ultrón** en el escritorio. Para diagnóstico puedes usar **Start Ultron.cmd** con consola.
2. Elige un modelo de chat local y su contexto. «Actualizar» vuelve a buscar modelos ya instalados en Ollama. «Cargar» permite precalentarlo durante cinco minutos de inactividad sin enviar la conversación. También puedes escribir directamente. Se admiten modelos GGUF locales con capacidad de generación y al menos 8K de contexto. Se excluyen modelos remotos y TranslateGemma, reservado para Hex. El panel no descarga pesos. El tamaño en disco no indica la VRAM necesaria. MiMo se ofrece primero a 64K si está instalado. Reduce el contexto si falta memoria y comprueba el uso de GPU con `ollama ps`.
3. Escribe o dicta con Hex en el campo de texto y revisa el mensaje antes de enviarlo. La esfera permite hablar directamente con Hex. Las respuestas aparecen por fragmentos y solo pasan al contexto cuando terminan.
4. Pulsa Esc o Detener para cancelar la consulta. El servidor interrumpe el flujo HTTP específico hacia Ollama. Ollama decide cuándo liberar la carga. No se detienen otros modelos ni se cierra el servicio.
5. «Borrar chat» elimina la conversación y el resumen de esta pestaña. No elimina registros de aplicaciones independientes. Cambiar de modelo conserva la conversación actual.

## Memoria local opcional

1. En la barra inferior abre **Memoria**. Crea una frase única de al menos 12 caracteres y repítela. La memoria se crea en disco al guardar la primera copia. Para volver a abrirla basta el primer campo. No hay recuperación de clave.
2. **Guardar chat actual** crea una copia independiente de los turnos completados que forman el contexto, con los resúmenes que ya existan. Revisa los datos sensibles antes de guardar. Los cambios posteriores requieren guardar otra copia.
3. **Retomar** recupera esa copia con el modelo seleccionado. Al retomar una sesión amplia usa un contexto igual o mayor.
4. Para consultar recuerdos sin restaurar el chat, escribe la pregunta y abre **Memoria**. Puedes ajustar la búsqueda por palabras. Se muestran hasta tres fragmentos por relevancia léxica, sin embeddings. Revisa uno y adjúntalo. Solo viaja a Ollama con el siguiente envío. Una respuesta puede repetir esos datos y quedar en el chat.
5. **Cerrar** oculta la ventana y deja la memoria abierta. **Bloquear** descarta la clave y el adjunto del panel, pero conserva el chat visible. **Borrar chat** limpia la pestaña y bloquea la memoria. Para quitar una copia persistente, selecciónala y usa **Eliminar copia**.

El navegador cifra el conjunto con AES-GCM de 256 bits y deriva la clave mediante PBKDF2-SHA256 con 600.000 iteraciones. El servidor local conserva el conjunto cifrado en `%LOCALAPPDATA%\UltronPrivado\memoria.sqlite3`. Límite de 1,3 MB de JSON sin cifrar por conjunto. Si otra pestaña guarda cambios, vuelve a desbloquear antes de guardar. No se sincroniza desde Ultrón. El cifrado no protege la sesión desbloqueada frente a programas locales, extensiones o un panel modificado. El borrado lógico no elimina copias del sistema ni garantiza borrado físico.

## Dictado opcional con la esfera

En Windows, abre Hex con Nemotron 3.5 ASR ya instalado. En **Sistema** elige **Hex · ES** y **Enviar**. Pulsa **Hablar** o la esfera, permite el micrófono y espera «Escuchando». Tras detectar actividad de voz por nivel de audio, el panel termina tras 1 segundo de silencio. En **Ajustar voz → Silencio para terminar el dictado** puedes elegir entre 0,5 y 4 segundos en pasos de 0,1. La preferencia se guarda en este equipo. Puedes terminar antes con otra pulsación. El ruido ambiente puede afectar la detección. Si pasan 12 segundos sin actividad, se cancela. Si se agotan los 30 segundos, hay un borrador o adjuntaste un recuerdo, revisa el texto antes de enviarlo. Elige **Revisar** para editar siempre. Esc cancela. Activa la voz local para oír las respuestas completas.

El navegador convierte el audio a WAV mono a 16 kHz en memoria. El servidor comprueba el puerto y PID de Hex mediante Windows y lee su credencial de `%APPDATA%\hex\local-api.json` para llamar a la API local v2. Solo usa la transcripción en español, sin automatizar teclas, pegar texto ni aplicar las transformaciones de Hex. Si la API no está disponible, revisa Hex. No se cambia de motor automáticamente. El panel no guarda audio en disco. Las consultas de voz siguen las mismas reglas de memoria que las escritas.

Whisper es una alternativa opcional. Solo si seleccionas ese motor, instala Whisper y sus pesos desde una consola con conexión:

```powershell
.\.venv\Scripts\python.exe -m pip install "faster-whisper>=1.2,<2" "av>=11,<19"
.\.venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

Durante el uso del panel, Whisper requiere pesos locales. Pulsa la esfera para iniciar el dictado, con un límite de 30 segundos. Esc descarta la captura. Una transcripción ya enviada a Whisper puede seguir procesándose en CPU aunque se descarte el resultado. Para usar el lector de Windows se requiere una voz española que el navegador identifique como local.

## Voz de Alex en CPU

En **Ajustar voz** elige **Alex · Kokoro FP32** y pulsa **Probar voz**. Alex está activo al iniciar y lee las respuestas de chat y los avisos del Piloto. Para evitar que se oiga información privada, pulsa **ULTRON ACTIVO** antes de consultar datos sensibles. Pulsa **Voz apagada** para reactivar la lectura. El panel recuerda el silencio entre inicios mediante un archivo vacío en `%LOCALAPPDATA%\UltronPrivado\voz.silencio`. La velocidad inicial es 1,00 y no hay filtros ni cambio de tono. Se reproduce por frases. Pulsa **ULTRON ACTIVO** para silenciar la voz o **Esc** para detener también la respuesta. La síntesis de una frase en curso puede terminar en CPU después de silenciarla.

Se reutiliza el entorno existente `%USERPROFILE%\KokoroVoz\.venv\Scripts\python.exe` con kokoro-onnx, NumPy, eSpeak y ONNX Runtime CPU. Coloca `kokoro-v1.0.onnx` (FP32) y `voices-v1.0.bin` en `%USERPROFILE%\KokoroVoz` o sus subcarpetas models, model o assets. No hay descargas automáticas. Un proceso auxiliar recibe frases mediante tuberías y entrega audio mono de 24 kHz a la pestaña. Se inicia al usar la voz y se cierra con el servidor. No se abre otro puerto. Si falla, el chat sigue disponible.

## Piloto de Windows y adjuntos

Piloto empieza apagado. Cada pestaña recibe una clave temporal al activarlo. El servidor la exige para consultar aplicaciones y ejecutar órdenes. Al apagarlo se revoca la clave y al cerrar la pestaña se solicita su revocación. Reiniciar Ultrón invalida todas las claves. Un cliente con el token de sesión del panel también puede solicitar la activación.

Activa **Piloto → Windows** en Privacidad. Mientras esté activo, el menú y las órdenes compatibles por voz o texto se ejecutan sin preguntar. Desactívalo cuando no lo uses. Una transcripción equivocada puede activar una acción. Ejemplos válidos son «Abre la calculadora», «Abre el bloc de notas», «Abre Paint», «Abre el explorador de archivos», «Abre el administrador de tareas», «Sube el volumen», «Baja el volumen», «Silencio» y «Reproducir o pausar».
«Listo, abre Foxmail y muéstrame los últimos correos» solicita abrir Foxmail y seleccionar una bandeja de entrada única y visible mediante Windows UI Automation. Conserva el orden actual de Foxmail. Si hay varias bandejas visibles o Windows no expone el control, selecciona Recibidos manualmente. Ultrón no extrae los mensajes.

Piloto consulta el menú Inicio mediante Get-StartApps al activarlo. El catálogo se queda en memoria y no se envía al modelo. Puedes decir «Abre» seguido del nombre visible o elegir una aplicación del menú. Se ignoran mayúsculas, tildes, espacios, guiones y puntos. Si instalas otra aplicación pulsa **Actualizar aplicaciones**. Las entradas ambiguas, algunos accesos administrativos y programas sin entrada compatible pueden quedar fuera. No se aceptan rutas ni argumentos dictados.

En dictado directo con Hex, si la aplicación no se reconoce, se vuelve a transcribir el mismo audio con Parakeet v3 local, sin guardar el audio ni cambiar los atajos. Si no hay coincidencia, se pide repetir. No se descargan modelos.

También puedes decir «Abre la calculadora y suma cincuenta y cinco más cien» o «En la calculadora multiplica 12 por 4». La segunda forma usa la ventana existente. Se admite una operación de suma, resta, multiplicación o división exacta con dos enteros de 0 a 999999 (en palabras hasta 999). El panel calcula el resultado por separado. Usa la Calculadora de Microsoft en modo Estándar y una sola ventana. La operación pulsa C para reemplazar el cálculo visible, introduce la fórmula y compara el resultado en pantalla. Si no logra verificarlo, lo indica. Esc no deshace una acción enviada a Windows.

El panel reconoce órdenes completas sin adjuntos y con Piloto activado. Las demás consultas pasan al chat. Ni el modelo ni los documentos reciben acceso a la ejecución. No permite comandos arbitrarios, clics libres, eliminación de archivos o navegación autónoma. La confirmación de envío indica que Windows recibió la solicitud, sin verificar el estado de la ventana.

Pulsa **+** para adjuntar un archivo TXT, CSV, MD o JSON en UTF-8 de hasta 48 KB, una imagen PNG, JPEG o WebP de hasta 12 MB o una captura única mediante el selector del navegador. Las imágenes se redimensionan y convierten a JPEG. Usa un modelo con visión. Revisa la vista previa antes de enviar. El adjunto se usa una vez y no se guarda en las copias, pero la respuesta puede repetir sus datos. Si falta contexto, usa un archivo más pequeño o aumenta el contexto.

## Contexto y privacidad

- Por defecto el panel conserva el texto en RAM. Cuando el historial supera el 75 % del presupuesto conservador o 1.023 mensajes, el mismo modelo resume intercambios antiguos y conserva los más recientes completos. El presupuesto cuenta bytes UTF-8 más un margen por mensaje, no tokens exactos. Puede compactar antes del límite real. Los resúmenes pueden omitir detalles. Si falla la operación, el historial de contexto anterior permanece intacto.
- El panel escucha en un puerto temporal de 127.0.0.1, valida origen y sesión y consulta Ollama en el puerto 11434 y Hex en su puerto local al dictar. No admite una URL elegida por el cliente. Si falta el modelo, no hay sustitución automática. Usa una instalación de Ollama de confianza con pesos locales y sin redirecciones. El navegador, sus extensiones, Hex y Ollama son procesos independientes. Si requieres aislamiento total, verifica el funcionamiento sin conexión.
- La cámara sigue bloqueada. La captura requiere selección manual y Piloto requiere activación manual. No se ha instalado Windows-MCP.
- Guarda audios, capturas, bases de datos y credenciales fuera del repositorio. Las exclusiones de Git son una precaución adicional. No protegen archivos ya registrados.
- En el repositorio completo se conserva el código de la edición conectada. Ejecutar `ultron.ultron_desktop` o los instaladores del proyecto original puede habilitar otros servicios y permisos. El acceso privado solo ejecuta `ultron_privado.py`.

## Mantenimiento del fork

El directorio `hud/` contiene una copia estática de los estilos y módulos del proyecto original, bajo la licencia del repositorio. No se extraen recursos del TSX al arrancar. Revisa los cambios visuales por separado al sincronizar con el original. Las automatizaciones heredadas con escritura, publicación o proveedores externos están en `.github/archived-workflows/`, fuera del directorio activo. Revisa permisos y secretos antes de reactivarlas.

Para comprobar el panel desde el repositorio completo ejecuta `python tests/test_privado.py`, `python tests/test_es_co_local.py` y `node tests/panel-privado.mjs`. Estas pruebas usan servicios simulados, sin acceso a tu GPU ni al micrófono.
