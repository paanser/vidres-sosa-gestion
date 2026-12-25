# Voz del taller

La aplicación envía cada tramo al parar (120 s o 2,5 MB como máximo). El Worker autentica al usuario y encola el trabajo en D1 sin consumir cuota de IA de pago. El agente de Windows consulta la cola por HTTPS saliente cada 2 s en reposo y cada 0,5 s durante tres minutos tras un trabajo. No necesita puertos de entrada. Las fotos y la interpretación del asistente conservan sus proveedores y cuotas.

## Instalación en Windows

Con la sesión de Windows que dispone de la credencial DPAPI, ejecutar `local-ai-agent\instalar.ps1`. Requiere el entorno Python 3.12 en voz-env y la caché de faster-whisper en voz-models, junto al directorio del repositorio. Se pueden indicar otras rutas con VS_PYTHON y VS_MODELS_DIR. El instalador guarda las rutas en runtime.json, instala las dependencias, descarga Piper Davefx y registra la tarea VidresSosaVoz al iniciar sesión. Mantener el equipo encendido, conectado y sin suspensión.

Whisper Small int8 usa 14 hilos y búsqueda de cinco candidatos. VS_WHISPER, VS_THREADS y VS_BEAM_SIZE permiten cambiar estos ajustes. Se necesita el modelo previamente descargado. Si falta, se intenta Small y después Base. La voz usa Piper es_ES-davefx-medium y MP3 mono a 48 kbps.

Consultar estado.txt, proceso.txt y agente.log en %LOCALAPPDATA%\VidresSosaVoz. Comprobar el PID y GET /ai/voz para confirmar la conexión. El lanzador reinicia Python tras un fallo. Para mantenimiento detener la tarea y comprobar que el proceso del agente se haya cerrado antes de reinstalar.

## Privacidad

El audio se procesa en memoria en el PC. D1 guarda temporalmente trabajos y resultados (90 s para dictado y 45 s para voz). El audio entrante se elimina al recogerlo. El agente y el mantenimiento purgan caducados. Las copias de recuperación de Cloudflare pueden retener datos. Sin conexión al agente se ofrece el teclado y la síntesis del dispositivo, según sus ajustes.

Para migrar de equipo, parar antes el agente anterior. Generar en el nuevo usuario una clave aleatoria de 32 bytes, proteger los bytes con DPAPI CurrentUser en %LOCALAPPDATA%\VidresSosaVoz\agente.dpapi y configurar LOCAL_AI_AGENT_SHA256 en el Worker con la huella SHA-256 hexadecimal del texto de la clave en hexadecimal minúsculo. La variable sustituye la huella de instalación de worker/local-ai.js. Nunca subir la clave. Comprobar la huella tras cada despliegue si se ha sustituido. El agente solo necesita conexiones HTTPS salientes al Worker.
