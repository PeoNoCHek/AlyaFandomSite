"""Правила форума (заглушка)."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import stub_html

router = APIRouter(tags=["pages"])


@router.get("/rules", response_class=HTMLResponse)
def rules_page():
    return stub_html("Правила форума", "Правила форума пока в разработке.")