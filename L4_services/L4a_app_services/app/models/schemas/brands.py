"""Pydantic schemas for brand pack management API contracts."""
import json
import re
from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


def _normalize_hex_color(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    v = v.strip()
    if len(v) == 4 and v.startswith("#"):
        v = "#" + v[1] * 2 + v[2] * 2 + v[3] * 2
    return v.upper()


def _validate_hex_color(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    v = _normalize_hex_color(v)
    if not re.match(r"^#[0-9A-F]{6}$", v):
        raise ValueError(f"Invalid hex color: {v}")
    return v


def _validate_json_string(v: Optional[str], field_name: str) -> Optional[str]:
    if v is None:
        return None
    try:
        json.loads(v)
    except (json.JSONDecodeError, TypeError):
        raise ValueError(f"{field_name} must be valid JSON")
    if len(v) > 2 * 1024 * 1024:
        raise ValueError(f"{field_name} exceeds 2MB size limit")
    return v


# --- Brand schemas ---

class BrandCreateRequest(BaseModel):
    name: str = Field(..., max_length=100)
    slug: str = Field(..., max_length=50, pattern=r"^[a-z0-9-]+$")

    @field_validator("slug")
    @classmethod
    def lowercase_slug(cls, v: str) -> str:
        return v.lower()


class BrandUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, max_length=100)
    is_active: Optional[bool] = None


class BrandResponse(BaseModel):
    brand_id: UUID
    name: str
    slug: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    active_pack_version: Optional[int] = None
    asset_count: Optional[int] = None

    class Config:
        from_attributes = True


class BrandListResponse(BaseModel):
    brands: list[BrandResponse]


# --- Brand Pack schemas ---

class BrandPackCreateRequest(BaseModel):
    tokens_json: str
    component_presets_json: Optional[str] = None
    config_json: Optional[str] = None
    clone_from_latest: bool = Field(default=False)

    @field_validator("tokens_json")
    @classmethod
    def validate_tokens(cls, v: str) -> str:
        return _validate_json_string(v, "tokens_json")

    @field_validator("component_presets_json")
    @classmethod
    def validate_presets(cls, v: Optional[str]) -> Optional[str]:
        return _validate_json_string(v, "component_presets_json")

    @field_validator("config_json")
    @classmethod
    def validate_config(cls, v: Optional[str]) -> Optional[str]:
        return _validate_json_string(v, "config_json")


class BrandPackUpdateRequest(BaseModel):
    tokens_json: Optional[str] = None
    component_presets_json: Optional[str] = None
    config_json: Optional[str] = None

    @field_validator("tokens_json")
    @classmethod
    def validate_tokens(cls, v: Optional[str]) -> Optional[str]:
        return _validate_json_string(v, "tokens_json")

    @field_validator("component_presets_json")
    @classmethod
    def validate_presets(cls, v: Optional[str]) -> Optional[str]:
        return _validate_json_string(v, "component_presets_json")

    @field_validator("config_json")
    @classmethod
    def validate_config(cls, v: Optional[str]) -> Optional[str]:
        return _validate_json_string(v, "config_json")


class BrandPackResponse(BaseModel):
    brand_pack_id: UUID
    brand_id: UUID
    version: int
    status: str
    tokens_json: str
    component_presets_json: Optional[str] = None
    config_json: Optional[str] = None
    published_at: Optional[datetime] = None
    published_by: Optional[str] = None
    created_at: datetime
    created_by: Optional[str] = None

    class Config:
        from_attributes = True


class BrandPackListResponse(BaseModel):
    packs: list[BrandPackResponse]


# --- Brand Asset schemas ---

ALLOWED_ASSET_TYPES = {
    "logo", "icon", "banner", "image", "font", "poster", "video",
    "graphic_element", "image_bank", "colour_palette", "social_media", "event",
}
ALLOWED_APPROVAL_STATUSES = {"draft", "approved", "archived"}


class BrandAssetCreateMetadata(BaseModel):
    asset_type: str = Field(..., max_length=20)
    name: str = Field(..., max_length=200)
    category: Optional[str] = Field(None, max_length=50)
    description: Optional[str] = Field(None, max_length=500)
    alt_text: Optional[str] = Field(None, max_length=500)
    variant: Optional[str] = Field(None, max_length=50)
    locale: Optional[str] = Field(None, max_length=5)
    ops_tags: Optional[str] = None
    social_tags: Optional[str] = None

    @field_validator("asset_type")
    @classmethod
    def validate_asset_type(cls, v: str) -> str:
        if v not in ALLOWED_ASSET_TYPES:
            raise ValueError(f"asset_type must be one of: {', '.join(sorted(ALLOWED_ASSET_TYPES))}")
        return v

    @field_validator("ops_tags", "social_tags")
    @classmethod
    def validate_tags_json(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        try:
            parsed = json.loads(v)
            if not isinstance(parsed, list):
                raise ValueError("Tags must be a JSON array")
        except json.JSONDecodeError:
            raise ValueError("Tags must be valid JSON")
        return v


class BrandAssetResponse(BaseModel):
    asset_id: UUID
    brand_id: UUID
    asset_type: str
    category: Optional[str] = None
    name: str
    description: Optional[str] = None
    blob_path: str
    content_type: str
    size_bytes: Optional[int] = None
    width: Optional[int] = None
    height: Optional[int] = None
    alt_text: Optional[str] = None
    variant: Optional[str] = None
    locale: Optional[str] = None
    approval_status: str
    ops_tags: Optional[str] = None
    social_tags: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime
    sas_url: Optional[str] = None

    class Config:
        from_attributes = True


class BrandAssetListResponse(BaseModel):
    assets: list[BrandAssetResponse]
