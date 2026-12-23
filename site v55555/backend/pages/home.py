"""Главная страница."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/", response_class=HTMLResponse)
def home_page():
    return read_page("index.html")


@router.get("/index.html", response_class=HTMLResponse)
def home_page_html():
    return read_page("index.html")