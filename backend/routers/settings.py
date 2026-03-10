"""Settings API: GET/POST settings, clear credentials."""
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

import settings_store
from storage_sqlite import clear_all_local_data

router = APIRouter()


class SettingsResponse(BaseModel):
    webex_domain: str
    llm_client_url: str
    llm_client_custom_urls: list[str]
    webex_token_present: bool
    webex_oauth_client_id_present: bool
    webex_oauth_client_secret_present: bool


class SettingsUpdate(BaseModel):
    webex_domain: Optional[str] = None
    webex_bearer_token: Optional[str] = None
    webex_client_id: Optional[str] = None
    webex_client_secret: Optional[str] = None
    llm_client_url: Optional[str] = None
    llm_client_custom_urls: Optional[list[str]] = None


def _is_valid_http_url(value: str) -> bool:
    parsed = urlparse(value)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


@router.get("", response_model=SettingsResponse)
def get_settings() -> SettingsResponse:
    s = settings_store.load_secrets()
    return SettingsResponse(
        webex_domain=s.get("webex_domain") or "cisco.webex.com",
        llm_client_url=settings_store.get_llm_client_url(),
        llm_client_custom_urls=settings_store.get_llm_client_custom_urls(),
        webex_token_present=bool(settings_store.get_webex_bearer_token()),
        webex_oauth_client_id_present=bool(settings_store.get_webex_client_id()),
        webex_oauth_client_secret_present=bool(settings_store.get_webex_client_secret()),
    )


@router.post("")
def post_settings(body: SettingsUpdate) -> dict:
    if body.webex_domain is not None:
        settings_store.update_secrets(webex_domain=body.webex_domain)
    if body.webex_bearer_token is not None:
        settings_store.update_secrets(webex_bearer_token=body.webex_bearer_token)
    if body.webex_client_id is not None:
        settings_store.update_secrets(webex_client_id=body.webex_client_id)
    if body.webex_client_secret is not None:
        settings_store.update_secrets(webex_client_secret=body.webex_client_secret)
    if body.llm_client_url is not None:
        normalized = body.llm_client_url.strip()
        if normalized:
            if not _is_valid_http_url(normalized):
                raise HTTPException(status_code=400, detail="LLM client URL must be a valid http(s) URL")
            settings_store.update_secrets(llm_client_url=normalized)
        else:
            settings_store.update_secrets(llm_client_url=settings_store.DEFAULT_LLM_CLIENT_URL)
    if body.llm_client_custom_urls is not None:
        normalized_custom_urls: list[str] = []
        seen: set[str] = set()
        for raw_value in body.llm_client_custom_urls:
            normalized = raw_value.strip()
            if not normalized:
                continue
            if not _is_valid_http_url(normalized):
                raise HTTPException(status_code=400, detail="Each custom LLM URL must be a valid http(s) URL")
            key = normalized.lower()
            if key in seen:
                continue
            seen.add(key)
            normalized_custom_urls.append(normalized)
        settings_store.update_secrets(llm_client_custom_urls=normalized_custom_urls)
    return {"ok": True}


@router.post("/clear-credentials")
def clear_credentials() -> dict:
    settings_store.clear_credentials()
    return {"ok": True}


@router.post("/clear-webex-credentials")
def clear_webex_credentials() -> dict:
    settings_store.clear_webex_credentials()
    return {"ok": True}


@router.post("/reset-all-data")
def reset_all_data() -> dict:
    settings_store.reset_all_data()
    clear_all_local_data()
    return {"ok": True}
