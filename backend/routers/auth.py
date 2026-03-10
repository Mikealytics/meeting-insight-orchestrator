"""OAuth routes for Webex login flow."""
import os
import secrets
import time
from urllib.parse import urlencode, urlparse, parse_qsl, urlunparse

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import RedirectResponse

import settings_store
from webex_client import exchange_oauth_code

router = APIRouter()

WEBEX_AUTHORIZE_URL = "https://webexapis.com/v1/authorize"
DEFAULT_SCOPES = (
    "spark:kms spark:people_read meeting:schedules_read meeting:participants_read "
    "meeting:transcripts_read meeting:recordings_read"
)
DEFAULT_REDIRECT_URI = "http://127.0.0.1:8765/oauth/webex/callback"
DEFAULT_UI_REDIRECT = "http://localhost:3001/settings"
STATE_TTL_SECONDS = 600
_oauth_states: dict[str, float] = {}


def _oauth_value_from_store(name: str) -> str:
    if name == "WEBEX_CLIENT_ID":
        return settings_store.get_webex_client_id() or ""
    if name == "WEBEX_CLIENT_SECRET":
        return settings_store.get_webex_client_secret() or ""
    return ""


def _oauth_value(name: str) -> str:
    return os.getenv(name, "").strip() or _oauth_value_from_store(name).strip()


def _missing_oauth_config() -> list[str]:
    required = ["WEBEX_CLIENT_ID", "WEBEX_CLIENT_SECRET"]
    return [name for name in required if not _oauth_value(name)]


def _required_oauth_value(name: str) -> str:
    value = _oauth_value(name)
    if not value:
        raise HTTPException(
            status_code=500,
            detail=(
                f"Webex sign-in needs {name} before it can continue. "
                "Add it to your environment or save it in Settings -> Stay signed in with Webex."
            ),
        )
    return value


def _append_query(url: str, params: dict[str, str]) -> str:
    parsed = urlparse(url)
    existing = dict(parse_qsl(parsed.query, keep_blank_values=True))
    existing.update(params)
    return urlunparse(parsed._replace(query=urlencode(existing)))


def _sanitize_callback_text(value: str, max_chars: int = 220) -> str:
    """Collapse whitespace and strip control-like noise from callback text."""
    cleaned = " ".join((value or "").replace("\r", " ").replace("\n", " ").split()).strip()
    return cleaned[:max_chars]


def _build_oauth_error_reason(error: str | None, error_description: str | None) -> tuple[str, str]:
    code = _sanitize_callback_text(error or "", 64).lower()
    description = _sanitize_callback_text(error_description or "", 220)

    if code == "invalid_scope":
        return code, (
            "Your Webex app setup is missing required permissions. Update the Webex integration "
            "to include spark:kms, spark:people_read, meeting:schedules_read, "
            "meeting:participants_read, meeting:transcripts_read, and meeting:recordings_read."
        )
    if code and description:
        return code, f"Webex OAuth error ({code}): {description}"
    if code:
        return code, f"Webex OAuth error: {code}"
    return "", "Webex login was not completed."


def _cleanup_states() -> None:
    now = time.time()
    expired = [key for key, created_at in _oauth_states.items() if now - created_at > STATE_TTL_SECONDS]
    for key in expired:
        _oauth_states.pop(key, None)


def _issue_state() -> str:
    _cleanup_states()
    state = secrets.token_urlsafe(24)
    _oauth_states[state] = time.time()
    return state


def _consume_state(state: str) -> bool:
    _cleanup_states()
    created_at = _oauth_states.pop(state, None)
    if created_at is None:
        return False
    return (time.time() - created_at) <= STATE_TTL_SECONDS


@router.get("/webex/config")
def webex_oauth_config() -> dict:
    missing = _missing_oauth_config()
    return {
        "configured": len(missing) == 0,
        "missing": missing,
        "redirect_uri": os.getenv("WEBEX_OAUTH_REDIRECT_URI", DEFAULT_REDIRECT_URI).strip() or DEFAULT_REDIRECT_URI,
    }


@router.get("/webex/start")
def start_webex_oauth() -> RedirectResponse:
    client_id = _required_oauth_value("WEBEX_CLIENT_ID")
    _required_oauth_value("WEBEX_CLIENT_SECRET")
    redirect_uri = os.getenv("WEBEX_OAUTH_REDIRECT_URI", DEFAULT_REDIRECT_URI).strip() or DEFAULT_REDIRECT_URI
    scopes = os.getenv("WEBEX_OAUTH_SCOPES", DEFAULT_SCOPES).strip() or DEFAULT_SCOPES
    state = _issue_state()

    query = urlencode({
        "client_id": client_id,
        "response_type": "code",
        "redirect_uri": redirect_uri,
        "scope": scopes,
        "state": state,
    })
    return RedirectResponse(url=f"{WEBEX_AUTHORIZE_URL}?{query}", status_code=302)


def _handle_webex_oauth_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    error_description: str | None = Query(default=None),
) -> RedirectResponse:
    ui_redirect = os.getenv("WEBEX_UI_REDIRECT_ON_SUCCESS", DEFAULT_UI_REDIRECT).strip() or DEFAULT_UI_REDIRECT

    if error:
        oauth_error, reason = _build_oauth_error_reason(error, error_description)
        params = {"oauth": "error", "reason": reason}
        if oauth_error:
            params["oauth_error"] = oauth_error
        return RedirectResponse(
            url=_append_query(ui_redirect, params),
            status_code=302,
        )
    if not code or not state:
        return RedirectResponse(
            url=_append_query(ui_redirect, {"oauth": "error", "reason": "OAuth callback is missing required parameters."}),
            status_code=302,
        )
    if not _consume_state(state):
        return RedirectResponse(
            url=_append_query(ui_redirect, {"oauth": "error", "reason": "OAuth state validation failed. Try signing in again."}),
            status_code=302,
        )

    client_id = _required_oauth_value("WEBEX_CLIENT_ID")
    client_secret = _required_oauth_value("WEBEX_CLIENT_SECRET")
    redirect_uri = os.getenv("WEBEX_OAUTH_REDIRECT_URI", DEFAULT_REDIRECT_URI).strip() or DEFAULT_REDIRECT_URI
    token_data, status_code, message = exchange_oauth_code(client_id, client_secret, code, redirect_uri)
    if token_data is None:
        reason = "Webex token exchange failed."
        if message:
            reason = f"{reason} {message}"
        return RedirectResponse(
            url=_append_query(
                ui_redirect,
                {"oauth": "error", "reason": reason, "status_code": str(status_code)},
            ),
            status_code=302,
        )

    access_token = (token_data.get("access_token") or "").strip()
    refresh_token = (token_data.get("refresh_token") or "").strip()
    if not access_token:
        return RedirectResponse(
            url=_append_query(ui_redirect, {"oauth": "error", "reason": "Token response did not include access token."}),
            status_code=302,
        )

    settings_store.update_secrets(
        webex_bearer_token=access_token,
        webex_access_token=access_token,
        webex_refresh_token=refresh_token or None,
        webex_token_type=(token_data.get("token_type") or "Bearer"),
        webex_access_token_expires_in=int(token_data.get("expires_in") or 0),
        webex_refresh_token_expires_in=int(token_data.get("refresh_token_expires_in") or 0),
    )
    return RedirectResponse(
        url=_append_query(ui_redirect, {"oauth": "success"}),
        status_code=302,
    )


@router.get("/webex/callback")
def webex_oauth_callback_api(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    error_description: str | None = Query(default=None),
) -> RedirectResponse:
    return _handle_webex_oauth_callback(
        code=code,
        state=state,
        error=error,
        error_description=error_description,
    )


@router.get("/webex/callback-compat")
def webex_oauth_callback_compat(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    error_description: str | None = Query(default=None),
) -> RedirectResponse:
    return _handle_webex_oauth_callback(
        code=code,
        state=state,
        error=error,
        error_description=error_description,
    )
