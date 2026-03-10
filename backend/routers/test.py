"""Test endpoints: Webex API connectivity."""
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException

import settings_store
from webex_client import get_webex_profile, test_webex_connection

router = APIRouter()


@router.post("/webex")
def test_webex() -> dict:
    token = settings_store.get_webex_bearer_token()
    if not token:
        raise HTTPException(status_code=400, detail="Webex bearer token not configured")
    domain = settings_store.get_webex_domain()
    ok, status_code, message = test_webex_connection(domain, token)
    return {
        "success": ok,
        "status_code": status_code,
        "message": message,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/me")
def get_me() -> dict:
    token = settings_store.get_webex_bearer_token()
    if not token:
        raise HTTPException(status_code=401, detail="Webex bearer token not configured")

    domain = settings_store.get_webex_domain()
    profile, status_code, message = get_webex_profile(domain, token)
    if profile is None:
        detail = "Unable to retrieve Webex user profile."
        if message:
            detail = f"{detail} {message}"
        raise HTTPException(status_code=401 if status_code in (0, 401, 403) else 502, detail=detail)
    return profile
