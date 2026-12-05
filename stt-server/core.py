"""Pure logic for the ScriptDesk speech-to-text server.

Nothing here imports FastAPI, torch or the models, so it can be tested anywhere.
"""
import os
import re
import threading
import time

# Languages the app may ask for, and which engine handles each.
# IndicConformer (AI4Bharat, MIT) covers the Indian languages; English goes to Whisper (MIT).
INDIC = {"as", "bn", "brx", "doi", "gu", "hi", "kn", "kok", "ks", "mai", "ml", "mni",
         "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur"}
ENGLISH = {"en"}
LANGS = INDIC | ENGLISH

MAX_BYTES = int(os.environ.get("STT_MAX_BYTES", 8 * 1024 * 1024))      # one upload
MAX_SECONDS = float(os.environ.get("STT_MAX_SECONDS", 60))               # one clip
PER_MINUTE = int(os.environ.get("STT_PER_MINUTE", 12))                   # clips per user per minute
PER_DAY = int(os.environ.get("STT_PER_DAY", 400))                        # clips per user per day
GRACE_DAYS = 3
DAY_MS = 86_400_000


class SttError(Exception):
    """An error the client may see. code is stable, message is plain English."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def check_lang(lang):
    lang = str(lang or "").strip().lower()
    if lang not in LANGS:
        raise SttError(400, "bad_language", "That language is not supported.")
    return lang


def engine_for(lang):
    return "whisper" if lang in ENGLISH else "indic"


def check_size(n):
    if n <= 0:
        raise SttError(400, "empty", "No audio was received.")
    if n > MAX_BYTES:
        raise SttError(413, "too_large", "The recording is too large. Keep clips under a minute.")


def check_duration(seconds):
    if seconds is None or seconds <= 0.2:
        raise SttError(400, "too_short", "The recording is too short.")
    if seconds > MAX_SECONDS + 1:
        raise SttError(413, "too_long", f"Keep each recording under {int(MAX_SECONDS)} seconds.")


def ffmpeg_args(src, dst):
    """Any browser recording (webm/opus, mp4/aac, ogg, wav) -> 16 kHz mono 16-bit WAV, capped in length."""
    return ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", src,
            "-t", str(MAX_SECONDS + 1), "-vn", "-ac", "1", "-ar", "16000", "-sample_fmt", "s16",
            "-f", "wav", dst]


def plan_ok(bill, now_ms=None):
    """Same rule as functions/billing.js view().pro: trial, subscribed, or within grace."""
    now = now_ms if now_ms is not None else int(time.time() * 1000)
    b = bill or {}
    st = b.get("status")
    end = b.get("periodEnd") or 0
    if st == "trial":
        return now < (b.get("trialEnds") or 0)
    if st == "authenticated":
        return True
    if st == "active":
        return (not end) or now < end + GRACE_DAYS * DAY_MS
    if st == "pending":
        return now < max(end, b.get("failedAt") or 0) + GRACE_DAYS * DAY_MS
    if st in ("cancelled", "completed"):
        return now < end
    return False


def bearer(header):
    m = re.match(r"^Bearer\s+(\S+)$", str(header or ""))
    if not m:
        raise SttError(401, "no_token", "Sign in to use voice typing.")
    return m.group(1)


def origins(value):
    """Comma-separated allowed origins from STT_ORIGINS. Never '*'."""
    out = [o.strip().rstrip("/") for o in str(value or "").split(",") if o.strip()]
    return [o for o in out if o != "*" and re.match(r"^https?://", o)]


def clean_text(t):
    t = re.sub(r"\s+", " ", str(t or "")).strip()
    return t[:5000]


class RateLimiter:
    """Per-user limits. In memory, so each server instance counts separately."""

    def __init__(self, per_minute=PER_MINUTE, per_day=PER_DAY, clock=time.time):
        self.per_minute, self.per_day, self.clock = per_minute, per_day, clock
        self.hits = {}
        self.lock = threading.Lock()

    def take(self, uid):
        now = self.clock()
        with self.lock:
            h = [t for t in self.hits.get(uid, []) if now - t < 86400]
            if len(h) >= self.per_day:
                raise SttError(429, "daily_limit", "You have reached today's voice typing limit.")
            if sum(1 for t in h if now - t < 60) >= self.per_minute:
                raise SttError(429, "slow_down", "Too many recordings in a minute. Wait a moment.")
            h.append(now)
            self.hits[uid] = h
