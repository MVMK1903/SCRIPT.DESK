"""ScriptDesk speech-to-text server.

POST /transcribe  (multipart: audio=<file>, lang=te|hi|en|...)
  Authorization: Bearer <Firebase ID token>
  -> {"text": "...", "lang": "te", "seconds": 4.2}
GET /healthz -> {"ok": true}
"""
import asyncio
import os
import subprocess
import tempfile
import time
import wave

import firebase_admin
from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from firebase_admin import auth as fb_auth
from firebase_admin import firestore

import core
import engines

firebase_admin.initialize_app()  # uses the service account of the host (Cloud Run) or GOOGLE_APPLICATION_CREDENTIALS
_db = firestore.client()
_limits = core.RateLimiter()
_gpu = asyncio.Semaphore(int(os.environ.get("STT_CONCURRENCY", 1)))
REQUIRE_PLAN = os.environ.get("STT_REQUIRE_PLAN", "1") == "1"

app = FastAPI(title="ScriptDesk STT", docs_url=None, redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=core.origins(os.environ.get("STT_ORIGINS", "")),
                   allow_methods=["POST", "GET", "OPTIONS"], allow_headers=["Authorization", "Content-Type"],
                   max_age=3600)


@app.exception_handler(core.SttError)
async def _stt_error(_req: Request, e: core.SttError):
    return JSONResponse({"error": {"code": e.code, "message": e.message}}, status_code=e.status)


@app.on_event("startup")
async def _startup():
    if os.environ.get("STT_PRELOAD", "1") == "1":
        await asyncio.to_thread(engines.preload)


@app.get("/healthz")
async def healthz():
    return {"ok": True}


def _user(header):
    token = core.bearer(header)
    try:
        return fb_auth.verify_id_token(token)
    except Exception:
        raise core.SttError(401, "bad_token", "Your sign-in has expired. Sign in again.")


def _plan(uid):
    if not REQUIRE_PLAN:
        return
    snap = _db.collection("profiles").document(uid).get()
    bill = (snap.to_dict() or {}).get("bill") if snap.exists else None
    if not core.plan_ok(bill):
        raise core.SttError(402, "plan", "Voice typing is part of ScriptDesk Pro.")


def _convert(raw_path):
    out = raw_path + ".wav"
    r = subprocess.run(core.ffmpeg_args(raw_path, out), capture_output=True, timeout=60)
    if r.returncode != 0 or not os.path.exists(out):
        raise core.SttError(400, "bad_audio", "That recording could not be read.")
    with wave.open(out) as w:
        secs = w.getnframes() / float(w.getframerate() or 16000)
    core.check_duration(secs)
    return out, secs


@app.post("/transcribe")
async def transcribe(request: Request, audio: UploadFile = File(...), lang: str = Form("te")):
    claims = _user(request.headers.get("authorization"))
    uid = claims["uid"]
    lang = core.check_lang(lang)
    await asyncio.to_thread(_plan, uid)
    _limits.take(uid)
    data = await audio.read(core.MAX_BYTES + 1)
    core.check_size(len(data))
    with tempfile.TemporaryDirectory() as d:
        raw = os.path.join(d, "in")
        with open(raw, "wb") as f:
            f.write(data)
        wav, secs = await asyncio.to_thread(_convert, raw)
        t0 = time.time()
        async with _gpu:
            try:
                text = await asyncio.to_thread(engines.transcribe, core.engine_for(lang), wav, lang)
            except Exception:
                raise core.SttError(500, "engine", "Voice typing failed. Try again.")
    return {"text": core.clean_text(text), "lang": lang, "seconds": round(secs, 1), "ms": int((time.time() - t0) * 1000)}
