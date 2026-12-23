"""Статьи (заглушка)."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import stub_html

router = APIRouter(tags=["pages"])


@router.get("/articles", response_class=HTMLResponse)
def articles_page():
    return stub_html("Статьи", "Раздел статей пока в разработке.")