"""Сообщества (заглушка)."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import stub_html

router = APIRouter(tags=["pages"])


@router.get("/communities", response_class=HTMLResponse)
def communities_page():
    return stub_html("Сообщества", "Страница сообществ пока в разработке.")