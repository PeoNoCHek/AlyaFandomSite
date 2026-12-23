"""Лента «Что нового»."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/new", response_class=HTMLResponse)
def new_page():
    return read_page("new.html")
