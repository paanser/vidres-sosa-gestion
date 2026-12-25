"""Voz de Vidres Sosa. Un solo trabajo a la vez. Sin archivos de audio locales."""
import base64
import io
import json
import os
import re
import logging.handlers
from piper_tts import PiperVoice
import sys
import time
import urllib.request as http
from pathlib import Path

import av
import numpy as np
from faster_whisper import WhisperModel

HOST = "https://vidres-sosa-ia.pausosagomez.workers.dev/agent/ai-jobs/"
TOKEN = os.environ.pop("VS_VOICE_TOKEN", "")
ROOT = Path(__file__).resolve().parents[2]
MODEL = os.getenv("VS_WHISPER", "small")
THREADS = int(os.getenv("VS_THREADS", "14"))
MODELS = Path(os.getenv("VS_MODELS_DIR", ROOT / "voz-models"))
VOCABULARY = ("Vidres Sosa, Pau Sosa, Tarragona, Reus. Parte de trabajo. Vidrio laminado 3+3, 4+4, 5+5, 6+6. Vidrio templado. "
              "Cámara 4-12-4, Climalit, doble acristalamiento. Canto pulido, mampara, espejo, aluminio, "
              "persiana, ventana, puerta corredera. Medidas en centímetros y milímetros: 2 por 90.")


class NoRedirect(http.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = http.build_opener(http.ProxyHandler({}), NoRedirect())
client.addheaders = [("User-Agent", "VidresSosaVoz/1.0")]


def post(url, body):
    headers = {"Content-Type": "application/json"}
    headers["Authorization"] = "Bearer " + TOKEN
    req = http.Request(url, json.dumps(body).encode(), headers)
    with client.open(req, timeout=15) as response:
        return json.loads(response.read(3500000))


def samples(data):
    fmt = {b"RIFF": "wav", b"OggS": "ogg", b"\x1aE\xdf\xa3": "matroska"}.get(data[:4])
    if not fmt and data[4:8] == b"ftyp":
        fmt = "mov"
    if not fmt or len(data) > 2_500_000:
        raise ValueError()
    resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
    chunks = []
    size = 0
    start = time.monotonic()
    with av.open(io.BytesIO(data), format=fmt, options={"protocol_whitelist": "pipe"}) as media:
        for frame in media.decode(audio=0):
            if time.monotonic() - start > 20 or frame.sample_rate < 8000:
                raise ValueError()
            for chunk in resampler.resample(frame):
                size += chunk.samples
                if size > 16000 * 125:
                    raise ValueError()
                chunks.append(chunk.to_ndarray().flatten())
        for chunk in resampler.resample(None):
            size += chunk.samples
            if size > 16000 * 125:
                raise ValueError()
            chunks.append(chunk.to_ndarray().flatten())
    return np.concatenate(chunks)


def synth(voice, text):
    buf = io.BytesIO()
    with av.open(buf, "w", format="mp3") as out:
        stream = out.add_stream("libmp3lame", rate=22050)
        stream.layout = "mono"
        stream.bit_rate = 48000
        for chunk in voice.synthesize(text):
            frame = av.AudioFrame.from_ndarray(chunk.audio_float_array.reshape(1, -1), format="flt", layout="mono")
            frame.sample_rate = chunk.sample_rate
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode(None):
            out.mux(packet)
    return buf.getvalue()


def load(size):
    if size in ("turbo", "large-v3-turbo"):
        size = str(next((MODELS / "models--mobiuslabsgmbh--faster-whisper-large-v3-turbo").glob("snapshots/*/model.bin")).parent)
    return WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=THREADS,
                        download_root=str(MODELS), local_files_only=True)


def transcribe(model, audio, words, beam):
    segments, _ = model.transcribe(audio, language="es", beam_size=beam,
        initial_prompt=("Vidrio laminado 5+5, canto pulido. " + words)[:900], vad_filter=True,
        vad_parameters={"threshold": 0.35, "min_silence_duration_ms": 700, "speech_pad_ms": 300},
        condition_on_previous_text=False)
    return " ".join(s.text.strip() for s in segments).strip()


def process(job):
    try:
        info = json.loads(job.get("note") or "{}")
    except ValueError:
        info = {"text": job["note"]}
    if info.get("kind") == "tts":
        data = synth(voice, info["text"])
        if len(data) > 200000:
            return {"failed": True}
        return {"audio": base64.b64encode(data).decode(), "mime": "audio/mpeg"}
    text = info.get("text", "")
    if job.get("audio"):
        audio = samples(base64.b64decode(job["audio"], validate=True))
        text = transcribe(model, audio, info.get("vocabulary") or VOCABULARY, int(os.getenv("VS_BEAM_SIZE", "5")))
    if not text or len(text) > 6000:
        return {"failed": True}
    return {"transcript": text, "fields": {}}


if __name__ == "__main__":
    import msvcrt
    root = Path(os.environ["LOCALAPPDATA"]) / "VidresSosaVoz"
    lock = (root / "instance.lock").open("a+b")
    try:
        msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        sys.exit(0)
    (root / "proceso.txt").write_text(str(os.getpid()))
    state = root / "estado.txt"
    state.write_text("Iniciando")
    log = logging.getLogger("voz")
    log.setLevel(logging.INFO)
    handler = logging.handlers.RotatingFileHandler(root / "agente.log", maxBytes=250000, backupCount=2)
    handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
    log.addHandler(handler)
    if not re.fullmatch("[a-f0-9]{64}", TOKEN):
        sys.exit(1)
    for size in dict.fromkeys([MODEL, "small", "base"]):
        try:
            model = load(size)
            active_model = {"model": size, "fallback": size != MODEL}
            break
        except Exception as exc:
            log.error("STT %s", type(exc).__name__)
    else:
        sys.exit(1)
    voice = PiperVoice.load(MODELS / "piper/es_ES-davefx-medium.onnx")
    last = active = 0
    while True:
        try:
            job = post(HOST + "claim", active_model)["job"]
            if time.monotonic() - last > 20 or not last:
                state.write_text("Conectado · STT+TTS", encoding="utf-8")
                last = time.monotonic()
            if not job:
                time.sleep(0.5 if time.monotonic() < active else 2)
                continue
            start = time.monotonic()
            try:
                result = process(job)
                if job.get("audio") and "transcript" in result:
                    result.update(active_model)
            except Exception as exc:
                log.error("Proceso %s", type(exc).__name__)
                result = {"failed": True}
            active = time.monotonic() + 180
            log.info("%s %.2fs", "TTS" if "audio" in result else "error" if result.get("failed") else "STT", time.monotonic()-start)
            try:
                post(HOST + job["id"] + "/result", result)
            finally:
                del job, result
        except Exception as exc:
            log.error("Red %s %s", type(exc).__name__, getattr(exc, "code", ""))
            state.write_text("Sin conexión", encoding="utf-8")
            last = 0
            time.sleep(10)
