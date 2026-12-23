"""Страница форумов."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/forums", response_class=HTMLResponse)
def forums_page():
    return read_page("forums.html")