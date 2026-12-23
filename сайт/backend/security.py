"""Пароли и проверка прав пользователя."""
import hashlib
import secrets

from fastapi import HTTPException, Request

from database import connect


def password_hash(password: str) -> str:
    # PBKDF2 включён в Python, поэтому для простого учебного запуска не нужна библиотека.
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 310000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    salt, expected = stored.split("$", 1)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 310000).hex()
    return secrets.compare_digest(actual, expected)


def current_user(request: Request):
    token = request.cookies.get("session")
    if not token:
        return None
    with connect() as db:
        row = db.execute("SELECT users.id, username, role FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=?", (token,)).fetchone()
    return dict(row) if row else None


def require_user(request: Request):
    user = current_user(request)
    if not user:
        raise HTTPException(401, "Сначала войдите в аккаунт")
    return user


def require_staff(request: Request, admin_only: bool = False):
    user = require_user(request)
    allowed = ("admin",) if admin_only else ("admin", "moderator")
    if user["role"] not in allowed:
        raise HTTPException(403, "Недостаточно прав")
    return user