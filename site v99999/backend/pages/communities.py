"""Страница сообществ."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/communities", response_class=HTMLResponse)
def communities_page():
    return read_page("communities.html")
