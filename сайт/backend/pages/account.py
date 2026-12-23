"""Личный кабинет."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import index_with_styles

router = APIRouter(tags=["pages"])


@router.get("/account", response_class=HTMLResponse)
def account_page():
    return index_with_styles()