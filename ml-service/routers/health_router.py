"""FastAPI router for service health checks."""

from __future__ import annotations

from fastapi import APIRouter, Request

from config import settings
from repositories.image_model_repository import ImageModelRepository
from repositories.text_model_repository import TextModelRepository
from schemas.common_schemas import HealthResponse

router = APIRouter(tags=["Health"])


def _build_health_payload(request: Request) -> dict:
    image_repo: ImageModelRepository = request.app.state.image_model_repository
    text_repo: TextModelRepository = request.app.state.text_model_repository
    all_loaded = image_repo.is_loaded and text_repo.is_loaded
    return {
        "status": "ok" if all_loaded else "degraded",
        "version": settings.APP_VERSION,
        "image_model_loaded": image_repo.is_loaded,
        "image_classes": image_repo.class_names,
        "text_models_loaded": text_repo.is_loaded,
        "errors": {
            "image_model": image_repo.load_error,
            "text_models": text_repo.load_error,
        },
    }


@router.get("/health", response_model=HealthResponse)
async def health_root(request: Request) -> dict:
    return _build_health_payload(request)


@router.get("/api/v1/health", response_model=HealthResponse)
async def health_v1(request: Request) -> dict:
    return _build_health_payload(request)
