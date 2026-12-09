"""FastAPI ML Service entrypoint loading trained models once during startup."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

_ML_ROOT = Path(__file__).resolve().parent
_CACHE_DIR = _ML_ROOT / ".cache"
(_CACHE_DIR / "keras").mkdir(parents=True, exist_ok=True)
(_CACHE_DIR / "matplotlib").mkdir(parents=True, exist_ok=True)
os.environ.setdefault("KERAS_HOME", str(_CACHE_DIR / "keras"))
os.environ.setdefault("MPLCONFIGDIR", str(_CACHE_DIR / "matplotlib"))
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from middleware.request_middleware import (
    RequestContextMiddleware,
    register_exception_handlers,
)
from repositories.image_model_repository import ImageModelRepository
from repositories.text_model_repository import TextModelRepository
from routers.combined_router import router as combined_router
from routers.health_router import router as health_router
from routers.image_router import router as image_router
from routers.text_router import router as text_router
from services.combined_prediction_service import CombinedPredictionService
from services.image_prediction_service import ImagePredictionService
from services.text_prediction_service import TextPredictionService
from utils.logging_config import configure_logging


def create_app(artifacts_dir: Path | None = None) -> FastAPI:
    logger = configure_logging(settings.ML_LOG_LEVEL)
    target_artifacts_dir = artifacts_dir or settings.ARTIFACTS_DIR

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        image_repo = ImageModelRepository(target_artifacts_dir)
        try:
            image_repo.load()
            logger.info("Loaded MobileNetV2 image model successfully.")
        except Exception as exc:  # noqa: BLE001
            logger.error("Failed to load image model at startup: %s", exc)

        text_repo = TextModelRepository(target_artifacts_dir)
        try:
            text_repo.load()
            logger.info("Loaded TF-IDF Logistic Regression text models successfully.")
        except Exception as exc:  # noqa: BLE001
            logger.error("Failed to load text models at startup: %s", exc)

        image_service = ImagePredictionService(
            repository=image_repo,
            confidence_threshold=settings.IMAGE_CONFIDENCE_THRESHOLD,
        )
        text_service = TextPredictionService(
            repository=text_repo,
            confidence_threshold=settings.TEXT_CONFIDENCE_THRESHOLD,
            category_department_map=settings.CATEGORY_DEPARTMENT_MAP,
        )
        combined_service = CombinedPredictionService(
            image_service=image_service,
            text_service=text_service,
            category_department_map=settings.CATEGORY_DEPARTMENT_MAP,
        )

        application.state.image_model_repository = image_repo
        application.state.text_model_repository = text_repo
        application.state.image_prediction_service = image_service
        application.state.text_prediction_service = text_service
        application.state.combined_prediction_service = combined_service
        yield

    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.add_middleware(RequestContextMiddleware)
    register_exception_handlers(application)

    application.include_router(health_router)
    application.include_router(image_router)
    application.include_router(text_router)
    application.include_router(combined_router)
    return application


app = create_app()
