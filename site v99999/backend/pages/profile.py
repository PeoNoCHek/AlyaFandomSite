"""Публичный профиль пользователя."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import index_with_styles

router = APIRouter(tags=["pages"])


@router.get("/profile/{username}", response_class=HTMLResponse)
def profile_page(username: str):
    return index_with_styles()