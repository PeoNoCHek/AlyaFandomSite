"""Правила форума."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/rules", response_class=HTMLResponse)
def rules_page():
    return read_page("rules.html")
