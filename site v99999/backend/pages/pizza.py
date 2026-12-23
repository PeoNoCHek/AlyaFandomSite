"""Пицца дня."""
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from .common import read_page

router = APIRouter(tags=["pages"])


@router.get("/pizza", response_class=HTMLResponse)
def pizza_page():
    return read_page("pizza.html")
