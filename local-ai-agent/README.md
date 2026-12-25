# Voz de partes

El navegador graba hasta 20 s. Cloudflare D1 recibe audio comprimido en base64 (máximo 768 KiB antes de codificar). Un único registro permite borrar el audio al entregar el resultado, sin objetos huérfanos. A los 90 s caduca el acceso. El agente limpia caducados al consultar y hay mantenimiento programado si se interrumpe. Las copias de recuperación del proveedor pueden retener datos. El agente consulta cada 5 s en reposo, unas 17 280 consultas diarias si está encendido todo el día. Se aplican las cuotas habituales de infraestructura. No hay llamadas de voz a servicios de IA de pago.

## Windows

Usar Python 3.12 y las carpetas voz-env y voz-models junto al directorio del repositorio. Desde la carpeta superior, con el repositorio en gestion-stock, instalar una vez y descargar el modelo público.

```powershell
python -m venv voz-env
.\voz-env\Scripts\python.exe -m pip install -r gestion-stock\local-ai-agent\requirements.txt
.\voz-env\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8', download_root='voz-models')"
```

Para migrar de equipo, parar antes el agente anterior. Generar en el nuevo usuario una clave aleatoria de 32 bytes, proteger los bytes con DPAPI CurrentUser en %LOCALAPPDATA%\VidresSosaVoz\agente.dpapi y configurar LOCAL_AI_AGENT_SHA256 en el Worker con la huella SHA-256 hexadecimal del texto de la clave en hexadecimal minúsculo. La variable sustituye la huella de instalación de worker/local-ai.js. Nunca subir la clave. Comprobar la huella tras cada despliegue si se ha sustituido. El agente solo necesita conexiones HTTPS salientes al Worker.

Ejecutar local-ai-agent\iniciar.ps1 bajo el mismo usuario después de iniciar sesión. Consultar estado.txt y proceso.txt en la misma carpeta que la credencial. Para detenerlo, finalizar ese proceso pythonw tras comprobar el PID. Si el equipo se apaga, seguirá disponible la entrada por texto. El dictado del teclado depende de los ajustes del dispositivo.

Whisper Base en CPU con dos hilos, un dictado simultáneo. Opcionalmente, con Ollama y qwen2.5:1.5b ya instalados en local, definir VS_OLLAMA=1 antes de arrancar para sugerir campos literales. Sin esa opción se usan las reglas del formulario. No se modifican las funciones de fotos.

Para una prueba de voz sin conexión ejecutar agent.py --test ejemplo.wav con el Python del entorno. Usar audio de prueba sin datos de clientes.
