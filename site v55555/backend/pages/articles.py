"""Страница статей."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from database import connect
from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/articles", response_class=HTMLResponse)
def articles_page():
    return read_page("articles.html")


@router.get("/articles/{article_id}", response_class=HTMLResponse)
def article_page(article_id: int):
    with connect() as db:
        found = db.execute("SELECT id FROM articles WHERE id=?", (article_id,)).fetchone()
    if not found:
        return HTMLResponse(read_page("article.html"), status_code=404)
    return read_page("article.html")
