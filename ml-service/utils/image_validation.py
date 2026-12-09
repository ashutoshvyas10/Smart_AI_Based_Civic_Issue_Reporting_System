"""Upload validation helpers for civic issue images."""

from __future__ import annotations

from fastapi import UploadFile

from utils.exceptions import InvalidInputError, PayloadTooLargeError, UnsupportedMediaError

ALLOWED_IMAGE_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


async def read_and_validate_image_upload(file: UploadFile, max_size_bytes: int) -> bytes:
    """Validate MIME type, non-empty payload, and byte size limit for an uploaded image."""
    if file.content_type and file.content_type.lower() not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise UnsupportedMediaError(
            f"Unsupported image content type: {file.content_type}",
            details={"allowed_content_types": sorted(ALLOWED_IMAGE_CONTENT_TYPES)},
        )

    payload = await file.read()
    if len(payload) == 0:
        raise InvalidInputError("Uploaded image file is empty.")
    if len(payload) > max_size_bytes:
        raise PayloadTooLargeError(
            f"Image exceeds max allowed size of {max_size_bytes} bytes.",
            details={"max_bytes": max_size_bytes, "received_bytes": len(payload)},
        )
    return payload
