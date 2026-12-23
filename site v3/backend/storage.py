"""Загрузка изображений на диск."""
import secrets

from fastapi import HTTPException, UploadFile

from database import get_upload_dir

MAX_IMAGE_SIZE = 5 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}


async def save_image(file: UploadFile) -> str:
    extension = IMAGE_TYPES.get(file.content_type or "")
    if not extension:
        raise HTTPException(415, "Поддерживаются JPEG, PNG, WebP и GIF")
    content = await file.read(MAX_IMAGE_SIZE + 1)
    if len(content) > MAX_IMAGE_SIZE:
        raise HTTPException(413, "Изображение должно быть не больше 5 МБ")
    signatures = {".jpg": (b"\xff\xd8\xff",), ".png": (b"\x89PNG\r\n\x1a\n",), ".gif": (b"GIF87a", b"GIF89a"), ".webp": (b"RIFF",)}
    if not any(content.startswith(signature) for signature in signatures[extension]):
        raise HTTPException(415, "Содержимое файла не похоже на изображение выбранного типа")
    if extension == ".webp" and content[8:12] != b"WEBP":
        raise HTTPException(415, "Некорректный файл WebP")
    filename = secrets.token_hex(16) + extension
    upload_dir = get_upload_dir()
    upload_dir.mkdir(parents=True, exist_ok=True)
    (upload_dir / filename).write_bytes(content)
    return "/uploads/" + filename