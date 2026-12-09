"""Configuration settings for the FastAPI ML service."""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "Civic Issue ML Service"
    APP_VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"
    ML_PORT: int = 8000
    ML_LOG_LEVEL: str = "info"
    ML_MAX_FILE_SIZE_BYTES: int = 5 * 1024 * 1024
    IMAGE_CONFIDENCE_THRESHOLD: float = 0.65
    TEXT_CONFIDENCE_THRESHOLD: float = 0.60
    CORS_ORIGINS: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://localhost:5000"]
    )
    ARTIFACTS_DIR: Path = Path(__file__).resolve().parent / "artifacts"
    CATEGORY_DEPARTMENT_MAP: dict[str, str] = Field(
        default_factory=lambda: {
            "Pothole": "Roads and Public Works Department",
            "Garbage": "Sanitation and Solid Waste Department",
            "Water Leakage": "Water Supply Department",
            "Streetlight Damage": "Electrical and Street Lighting Department",
        }
    )


settings = Settings()
