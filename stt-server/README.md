# ScriptDesk speech-to-text server

Voice typing for ScriptDesk. The app records a short clip (up to 60 seconds), sends it here, and gets text back. Nothing runs on the user's device.

| Language | Engine | Licence |
|---|---|---|
| Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali and the other 22 official Indian languages | AI4Bharat IndicConformer 600M (`ai4bharat/indic-conformer-600m-multilingual`) | MIT |
| English | Whisper large-v3-turbo through faster-whisper | MIT |

The user picks the language next to the mic. IndicConformer has no automatic language detection and no English, so the choice matters. The first pick comes from the languages in the user's profile.

## What the server checks

- A Firebase ID token (`Authorization: Bearer …`), verified with firebase-admin.
- The user's plan, read from `profiles/{uid}.bill` with the same rule as `functions/billing.js` (trial, subscribed, or within the 3-day grace). Set `STT_REQUIRE_PLAN=0` to allow every signed-in user.
- Size (8 MB), length (60 s), and per-user limits (12 clips a minute, 400 a day). The limits are counted in memory, so each running instance counts on its own.
- CORS: only the origins in `STT_ORIGINS`.

Audio is converted with ffmpeg to 16 kHz mono WAV in a temporary folder and deleted after each request. Nothing is stored.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `HF_TOKEN` | (required) | Hugging Face token. The IndicConformer repo is gated: sign in to Hugging Face, open the model page and accept its terms first. |
| `STT_ORIGINS` | (required) | e.g. `https://scriptdesk-3bed2.web.app,https://scriptdesk-3bed2.firebaseapp.com` |
| `STT_DEVICE` | `cpu` | `cuda` on a GPU machine (build the image with `--build-arg DEVICE=cuda`) |
| `STT_INDIC_DECODER` | `rnnt` | `ctc` is faster, `rnnt` is more accurate |
| `STT_WHISPER_MODEL` | `large-v3-turbo` | any faster-whisper model name |
| `STT_ENGLISH` | `1` | `0` skips loading Whisper at start-up |
| `STT_PRELOAD` | `1` | load the models at start-up instead of on the first request |
| `STT_REQUIRE_PLAN` | `1` | `0` lets every signed-in user dictate |
| `STT_MAX_SECONDS`, `STT_MAX_BYTES`, `STT_PER_MINUTE`, `STT_PER_DAY`, `STT_CONCURRENCY` | 60, 8 MB, 12, 400, 1 | limits |

The server also needs Google credentials for the Firebase project (to check tokens and read the plan). On Cloud Run in the same project this is automatic; elsewhere set `GOOGLE_APPLICATION_CREDENTIALS` to a service-account key with Firestore read access.

## Run it

```bash
cd stt-server
docker build -t scriptdesk-stt .                          # CPU
docker run -p 8080:8080 -e HF_TOKEN=hf_xxx \
  -e STT_ORIGINS=http://localhost:5000 \
  -e GOOGLE_APPLICATION_CREDENTIALS=/key.json -v $PWD/key.json:/key.json:ro \
  scriptdesk-stt
curl localhost:8080/healthz
```

### Google Cloud Run (same project as ScriptDesk)

```bash
gcloud run deploy scriptdesk-stt --source stt-server --region asia-south1 \
  --memory 8Gi --cpu 4 --timeout 120 --concurrency 2 --min-instances 0 \
  --set-env-vars STT_ORIGINS=https://scriptdesk-3bed2.web.app,https://scriptdesk-3bed2.firebaseapp.com \
  --set-secrets HF_TOKEN=hf-token:latest
```

For a GPU, check first that Cloud Run GPUs are offered in the region you want (they are not in every region), then add `--gpu 1 --gpu-type nvidia-l4` and build with `--build-arg DEVICE=cuda`. Any other GPU host that runs Docker works too.

### Switch it on in the app

Add the server's address to `config/firebase.public.json` and rebuild. The mic appears only when `"server": true` is also set and the user is signed in.

```json
"server": true,
"stt": "https://scriptdesk-stt-xxxxx.a.run.app"
```

The build now sends `Permissions-Policy: microphone=(self)`, so the hosted site and the desktop apps may ask for the microphone. The claude.ai preview cannot use the microphone.

## Cost and speed

The models are free; the server is not.

- **CPU, scale to zero:** cheapest. A 10–20 second clip takes a few seconds once the models are loaded. The first request after the server has been idle waits while the models load (tens of seconds). Set `--min-instances 1` to avoid that, at the price of an always-on machine.
- **GPU:** fast, but an always-on GPU costs far more than everything else in the pricing sheet. Add it to the Running costs tab before switching it on.

## Tests

```bash
cd stt-server && python -m pytest -q tests     # pure logic, no models needed
```

The real models and the full path (browser → server → text) have not been run yet: they need the model downloads and a machine with enough memory. Run one recording in each language after the first deploy.

## Other models

`bodhan-ai/indic-transcribe-*` (built on AI4Bharat's work) handles mixed Telugu-English speech better, but it uses its own "Indic Open Model License" with share-alike terms. Read that licence before swapping it in.
