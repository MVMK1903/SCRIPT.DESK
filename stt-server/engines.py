"""Model wrappers. Loaded once, on first use (or at start-up when STT_PRELOAD=1)."""
import os
import threading

DEVICE = os.environ.get("STT_DEVICE", "cpu")          # "cpu" or "cuda"
INDIC_MODEL = os.environ.get("STT_INDIC_MODEL", "ai4bharat/indic-conformer-600m-multilingual")
INDIC_DECODER = os.environ.get("STT_INDIC_DECODER", "rnnt")   # "rnnt" (more accurate) or "ctc" (faster)
WHISPER_MODEL = os.environ.get("STT_WHISPER_MODEL", "large-v3-turbo")

_lock = threading.Lock()
_models = {}


def _indic():
    with _lock:
        if "indic" not in _models:
            import torch  # noqa: F401
            from transformers import AutoModel
            # The repo is gated: set HF_TOKEN to a token whose account accepted the model's terms.
            m = AutoModel.from_pretrained(INDIC_MODEL, trust_remote_code=True, token=os.environ.get("HF_TOKEN"))
            if DEVICE == "cuda" and hasattr(m, "to"):
                m = m.to("cuda")
            _models["indic"] = m
        return _models["indic"]


def _whisper():
    with _lock:
        if "whisper" not in _models:
            from faster_whisper import WhisperModel
            _models["whisper"] = WhisperModel(WHISPER_MODEL, device=DEVICE,
                                              compute_type="float16" if DEVICE == "cuda" else "int8")
        return _models["whisper"]


def transcribe(engine, wav_path, lang):
    if engine == "indic":
        import torch
        import torchaudio
        wav, sr = torchaudio.load(wav_path)
        wav = torch.mean(wav, dim=0, keepdim=True)
        if sr != 16000:
            wav = torchaudio.transforms.Resample(orig_freq=sr, new_freq=16000)(wav)
        with torch.inference_mode():
            out = _indic()(wav, lang, INDIC_DECODER)
        return out if isinstance(out, str) else " ".join(map(str, out))
    if engine == "whisper":
        segs, _info = _whisper().transcribe(wav_path, language=lang, vad_filter=True, beam_size=5)
        return " ".join(s.text for s in segs)
    raise ValueError(engine)


def preload():
    _indic()
    if os.environ.get("STT_ENGLISH", "1") == "1":
        _whisper()
