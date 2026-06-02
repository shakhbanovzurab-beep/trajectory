# Trajectory recsys service — two-tower retrieval + GNN ranking + serving.
# torch/PyG are isolated to this image so the API backend stays at 1 GB.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    MODEL_DIR=/var/lib/recsys/models \
    DATA_DIR=/var/lib/recsys/data

WORKDIR /app

# CPU-only torch from the dedicated wheel index keeps the image slim (no CUDA).
COPY requirements.txt .
RUN pip install --upgrade pip \
 && pip install torch==2.4.1 --index-url https://download.pytorch.org/whl/cpu \
 && pip install -r requirements.txt

COPY . .

RUN mkdir -p "$MODEL_DIR" "$DATA_DIR"

EXPOSE 8500

# Serve the recommender API. Training/data-gen are invoked as one-off commands
# (python -m recsys.train.train_two_tower, etc.) by the scheduled retrain job.
CMD ["uvicorn", "recsys.serving.app:app", "--host", "0.0.0.0", "--port", "8500", "--workers", "2"]
