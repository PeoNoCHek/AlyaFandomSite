"""Что нового (заглушка)."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import stub_html

router = APIRouter(tags=["pages"])


@router.get("/new", response_class=HTMLResponse)
def new_page():
    return stub_html("Что нового", "Лента новых тем пока в разработке.")