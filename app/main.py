from __future__ import annotations

import io
import json
import warnings
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import joblib
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from app.features import extract_features
from app.reports import GeminiApiError, build_word_document, generate_gemini_draft


PROJECT_ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS_DIR = PROJECT_ROOT / "artifacts"
SAMPLES_DIR = PROJECT_ROOT / "app" / "static" / "samples"
MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png"}


class SamplePredictionRequest(BaseModel):
    sample_id: str


class ReportDraftRequest(BaseModel):
    label: Literal[0, 1]
    model_score: float = Field(ge=0, le=1)
    decision_threshold: float = Field(ge=0, le=1)
    product_name: str = Field(default="", max_length=120)
    memo: str = Field(default="", max_length=2000)


class WordDownloadRequest(ReportDraftRequest):
    source: Literal["practice", "gemini"]
    reviewed_text: str = Field(min_length=1, max_length=12000)
    reviewed: bool


@asynccontextmanager
async def lifespan(application: FastAPI):
    model_path = ARTIFACTS_DIR / "model.joblib"
    sample_manifest_path = ARTIFACTS_DIR / "sample_manifest.json"
    if not model_path.is_file():
        raise FileNotFoundError(f"Trained model not found: {model_path}")
    if not sample_manifest_path.is_file():
        raise FileNotFoundError(f"Sample manifest not found: {sample_manifest_path}")

    sample_manifest = json.loads(sample_manifest_path.read_text(encoding="utf-8"))
    if not isinstance(sample_manifest, list) or not sample_manifest:
        raise ValueError(f"Sample manifest is empty or invalid: {sample_manifest_path}")
    for sample in sample_manifest:
        sample_path = SAMPLES_DIR / sample["file"]
        if not sample_path.is_file():
            raise FileNotFoundError(f"Preselected sample image not found: {sample_path}")

    application.state.model_bundle = joblib.load(model_path)
    application.state.samples = {sample["id"]: sample for sample in sample_manifest}
    yield


app = FastAPI(
    title="금속 표면 분류 교육용 대시보드",
    description="KolektorSDD 기반 교육용 분류 모델입니다. 임의 제품의 품질을 보증하지 않습니다.",
    lifespan=lifespan,
)
app.mount("/static", StaticFiles(directory=PROJECT_ROOT / "app" / "static"), name="static")


@app.get("/", include_in_schema=False)
def dashboard() -> FileResponse:
    return FileResponse(PROJECT_ROOT / "app" / "static" / "index.html")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "model": "loaded"}


@app.get("/api/samples")
def list_samples() -> list[dict[str, str]]:
    return [
        {"id": sample_id, "title": f"사전 지정 예제 {index:02d}"}
        for index, sample_id in enumerate(app.state.samples, start=1)
    ]


def _read_image(data: bytes, content_type: str | None) -> Image.Image:
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail="JPG 또는 PNG 이미지 파일만 지원합니다.")
    if not data:
        raise HTTPException(status_code=400, detail="업로드된 이미지가 비어 있습니다.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            image = Image.open(io.BytesIO(data))
            if image.format not in {"JPEG", "PNG"}:
                raise HTTPException(status_code=415, detail="JPG 또는 PNG 이미지 파일만 지원합니다.")
            if (
                image.width <= 0
                or image.height <= 0
                or image.width > 8192
                or image.height > 8192
                or image.width * image.height > MAX_IMAGE_PIXELS
            ):
                raise HTTPException(status_code=413, detail="이미지 크기 제한을 초과했습니다.")
            image.load()
            return image.copy()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        raise HTTPException(status_code=400, detail="이미지를 읽을 수 없습니다. 파일 형식과 손상 여부를 확인하세요.") from error


def _predict_image(image: Image.Image, model_bundle: dict[str, Any]) -> dict[str, Any]:
    features = extract_features(image).reshape(1, -1)
    scaled_features = model_bundle["scaler"].transform(features)
    defect_score = float(model_bundle["classifier"].predict_proba(scaled_features)[0, 1])
    threshold = float(model_bundle["threshold"])
    label = int(defect_score >= threshold)
    return {
        "label": label,
        "verdict": "불량" if label == 1 else "정상",
        "defect_score": defect_score,
        "decision_threshold": threshold,
    }


@app.post("/api/predict")
async def predict(file: UploadFile = File(...)) -> dict[str, Any]:
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        await file.close()
        raise HTTPException(status_code=415, detail="JPG 또는 PNG 이미지 파일만 지원합니다.")
    try:
        data = await file.read(MAX_IMAGE_BYTES + 1)
    finally:
        await file.close()
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="파일 크기는 15 MB 이하여야 합니다.")

    image = _read_image(data, file.content_type)
    return _predict_image(image, app.state.model_bundle)


@app.post("/api/predict/sample")
def predict_sample(request: SamplePredictionRequest) -> dict[str, Any]:
    sample = app.state.samples.get(request.sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="사전 지정 예제를 찾을 수 없습니다.")
    sample_path = SAMPLES_DIR / sample["file"]
    try:
        with Image.open(sample_path) as image:
            image.load()
            return _predict_image(image, app.state.model_bundle)
    except (UnidentifiedImageError, OSError, ValueError) as error:
        raise HTTPException(status_code=500, detail="사전 지정 예제를 읽을 수 없습니다.") from error


@app.get("/api/samples/{sample_id}/image")
def get_sample_image(sample_id: str) -> FileResponse:
    sample = app.state.samples.get(sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="사전 지정 예제를 찾을 수 없습니다.")
    return FileResponse(SAMPLES_DIR / sample["file"], media_type="image/jpeg")


@app.get("/api/samples/{sample_id}/answer")
def reveal_sample_answer(sample_id: str) -> dict[str, Any]:
    sample = app.state.samples.get(sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="사전 지정 예제를 찾을 수 없습니다.")
    label = int(sample["expected_label"])
    return {"label": label, "verdict": "불량" if label == 1 else "정상"}


@app.post("/api/report/gemini")
async def create_gemini_draft(
    request: ReportDraftRequest,
    gemini_api_key: str | None = Header(default=None, alias="X-Gemini-Api-Key"),
) -> dict[str, str]:
    if not gemini_api_key or not gemini_api_key.strip():
        raise HTTPException(status_code=400, detail="Gemini API 키를 입력하세요.")
    try:
        draft = await asyncio.to_thread(
            generate_gemini_draft,
            gemini_api_key.strip(),
            verdict="불량" if request.label == 1 else "정상",
            model_score=request.model_score,
            decision_threshold=request.decision_threshold,
            product_name=request.product_name,
            memo=request.memo,
        )
    except GeminiApiError as error:
        raise HTTPException(status_code=error.status_code, detail=error.message) from error
    return {
        "source": "gemini",
        "model": "gemini-3.5-flash-lite",
        "draft": draft,
    }


@app.post("/api/report/word")
def download_word_report(request: WordDownloadRequest) -> StreamingResponse:
    if not request.reviewed:
        raise HTTPException(
            status_code=400,
            detail="보고서를 직접 검토하고 확인한 뒤 다운로드할 수 있습니다.",
        )
    document = build_word_document(
        product_name=request.product_name,
        verdict="불량" if request.label == 1 else "정상",
        model_score=request.model_score,
        decision_threshold=request.decision_threshold,
        source_label=(
            "Gemini 생성 초안(사람이 수정·검토함)"
            if request.source == "gemini"
            else "연습용 초안(생성형 AI 미사용, 사람이 수정·검토함)"
        ),
        reviewed_text=request.reviewed_text,
    )
    return StreamingResponse(
        document,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": 'attachment; filename="surface-inspection-report.docx"',
            "Cache-Control": "no-store",
            "Pragma": "no-cache",
        },
    )
