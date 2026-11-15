"""Petit service HTTP qui met le modèle entraîné à la disposition de l'application COOPAGRI-AZA.

Il respecte exactement le contrat attendu par backend/src/services/ai/genericHttpProvider.js :
  Requête  : POST /predict, multipart/form-data, champ fichier "image",
             en-tête "Authorization: Bearer <SERVICE_API_KEY>"
  Réponse  : {"label": "cssvd", "score": 0.93, "model_version": "resnet50-2026-11-02"}

Utilisation :
    set SERVICE_API_KEY=une_longue_chaine_secrete        (Windows : set ; Linux/Mac : export)
    python serve.py --model models/run1/best.pt --port 8001

Puis dans backend\\.env :
    AI_MODE=real
    AI_PROVIDER=modele-local
    AI_API_URL=http://127.0.0.1:8001/predict
    AI_API_KEY=<la même chaîne que SERVICE_API_KEY>
    AI_LABELS_SWOLLEN=cssvd
    AI_LABELS_HEALTHY=healthy

Sécurité : le service n'écoute par défaut que sur cette machine (127.0.0.1) et refuse de démarrer
sans clé. Il ne conserve aucune image.
"""
from __future__ import annotations

import argparse
import hmac
import io
import os
import sys
import threading

import torch
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

import common

MAX_BYTES = 10 * 1024 * 1024
# Anti « bombe de décompression » : une image minuscule en taille de fichier peut être énorme en pixels.
Image.MAX_IMAGE_PIXELS = 60_000_000


def create_app(model_path: str, api_key: str, cpu: bool) -> FastAPI:
    device = common.pick_device(cpu)
    model, ckpt = common.load_checkpoint(model_path, device)
    classes = ckpt["classes"]
    transform = common.eval_transform(ckpt["img_size"])
    lock = threading.Lock()
    app = FastAPI(title="Service d'analyse COOPAGRI-AZA", docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/health")
    def health():
        return {"status": "ok", "model_version": ckpt["model_version"], "classes": classes, "device": device.type}

    @app.post("/predict")
    def predict(image: UploadFile = File(...), authorization: str | None = Header(default=None)):
        expected = f"Bearer {api_key}"
        if authorization is None or not hmac.compare_digest(authorization.encode(), expected.encode()):
            raise HTTPException(status_code=401, detail="Clé invalide.")

        data = image.file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Image trop volumineuse.")
        try:
            img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise HTTPException(status_code=422, detail="Image illisible.")

        x = transform(img).unsqueeze(0).to(device)
        with lock, torch.no_grad():
            probs = torch.softmax(model(x), dim=1)[0].cpu()
        score, idx = probs.max(0)
        return {"label": classes[int(idx)], "score": round(float(score), 4), "model_version": ckpt["model_version"]}

    return app


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True, help="fichier best.pt produit par train.py")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8001)
    ap.add_argument("--cpu", action="store_true")
    args = ap.parse_args()

    key = os.environ.get("SERVICE_API_KEY", "")
    if len(key) < 16:
        sys.exit("Définis d'abord la variable SERVICE_API_KEY (16 caractères minimum). Voir l'aide en tête de serve.py.")

    import uvicorn

    uvicorn.run(create_app(args.model, key, args.cpu), host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
