"""Страница статей."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/articles", response_class=HTMLResponse)
def articles_page():
    return read_page("articles.html")
