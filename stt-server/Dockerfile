# ScriptDesk speech-to-text server.
#   CPU:  docker build -t scriptdesk-stt .
#   GPU:  docker build --build-arg DEVICE=cuda -t scriptdesk-stt .
FROM python:3.11-slim
ARG DEVICE=cpu
ENV STT_DEVICE=${DEVICE} PYTHONUNBUFFERED=1 PORT=8080 HF_HOME=/models
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
 && if [ "$DEVICE" = "cuda" ]; then pip install --no-cache-dir onnxruntime-gpu==1.20.1; else pip install --no-cache-dir onnxruntime==1.20.1; fi
COPY core.py engines.py app.py ./
RUN useradd -m stt && mkdir -p /models && chown stt /models
USER stt
CMD exec uvicorn app:app --host 0.0.0.0 --port ${PORT} --workers 1
