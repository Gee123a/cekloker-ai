"""Pre-filter lokal: OCR ONNX + Error Level Analysis. Jalankan: uvicorn app:app --port 8001"""
import io
import time

import numpy as np
from fastapi import FastAPI, HTTPException, UploadFile
from PIL import Image, ImageChops, UnidentifiedImageError
from rapidocr_onnxruntime import RapidOCR

MAX_BYTES = 5 * 1024 * 1024
app = FastAPI()
ocr = RapidOCR()


def ela_score(img: Image.Image) -> float:
    """Persentil 99 selisih setelah re-kompresi JPEG. Indikasi saja, bukan bukti editan."""
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=90)
    return float(np.percentile(np.asarray(ImageChops.difference(img, Image.open(buf))), 99))


def analyze(data: bytes) -> dict:
    start = time.perf_counter()
    img = Image.open(io.BytesIO(data)).convert("RGB")
    img.thumbnail((1280, 1280))
    lines, _ = ocr(np.asarray(img)[:, :, ::-1])
    return {
        "text": "\n".join(line[1] for line in lines or []),
        "ela_score": ela_score(img),
        "elapsed_ms": round((time.perf_counter() - start) * 1000),
    }


@app.post("/prefilter")
def prefilter(image: UploadFile):
    data = image.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Gambar maksimal 5 MB")
    try:
        return analyze(data)
    except (UnidentifiedImageError, Image.DecompressionBombError):
        raise HTTPException(400, "Bukan gambar yang valid")
