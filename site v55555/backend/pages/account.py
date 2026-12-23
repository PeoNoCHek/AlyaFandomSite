"""Личный кабинет."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/account", response_class=HTMLResponse)
def account_page():
    return read_page("account.html")