"""Domain exceptions for centralized ML service error handling."""

from __future__ import annotations

from typing import Any


class MLServiceError(Exception):
    """Base application exception carrying HTTP status and machine-readable code."""

    def __init__(
        self,
        message: str,
        status_code: int = 500,
        code: str = "INTERNAL_ERROR",
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details


class InvalidInputError(MLServiceError, ValueError):
    def __init__(self, message: str, details: Any = None) -> None:
        super().__init__(message=message, status_code=400, code="INVALID_INPUT", details=details)


class UnsupportedMediaError(MLServiceError):
    def __init__(self, message: str, details: Any = None) -> None:
        super().__init__(message=message, status_code=415, code="UNSUPPORTED_MEDIA_TYPE", details=details)


class PayloadTooLargeError(MLServiceError):
    def __init__(self, message: str, details: Any = None) -> None:
        super().__init__(message=message, status_code=413, code="PAYLOAD_TOO_LARGE", details=details)


class ModelNotLoadedError(MLServiceError):
    def __init__(self, message: str, details: Any = None) -> None:
        super().__init__(message=message, status_code=503, code="MODEL_UNAVAILABLE", details=details)
