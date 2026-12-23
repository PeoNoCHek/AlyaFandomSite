"""Pydantic-схемы входящих данных API."""
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class RegisterData(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[\wА-Яа-яЁё.-]+$")
    password: str = Field(min_length=8, max_length=128)


class LoginData(BaseModel):
    username: str
    password: str


class ArticleData(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=1, max_length=20000)
    category: str = Field(default="all", max_length=128)

    @field_validator("category")
    @classmethod
    def valid_categories(cls, value):
        allowed = {"games", "software", "hardware", "mobile", "tech", "cinema", "science", "offtop"}
        parts = [part.strip() for part in value.split(",") if part.strip()]
        if not parts or any(part not in allowed for part in parts):
            raise ValueError("Выберите одну или несколько доступных категорий")
        return ",".join(dict.fromkeys(parts))


class CommentData(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    parent_id: Optional[int] = None


class RoleData(BaseModel):
    role: str = Field(pattern=r"^(user|moderator|admin)$")


class ReportData(BaseModel):
    target_type: str = Field(pattern=r"^(article|comment)$")
    target_id: int = Field(gt=0)
    reason: str = Field(min_length=5, max_length=1000)

class PasswordData(BaseModel):
    old_password: str = Field(max_length=128)
    new_password: str = Field(min_length=8, max_length=128)