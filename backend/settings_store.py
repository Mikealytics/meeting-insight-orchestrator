"""
Encrypted local storage for secrets. MVP: AES-256-GCM via cryptography.
Path: local Application Support directory for Meeting Insight Orchestrator.
Key stored in app support directory so data remains readable across restarts.
"""
import json
import os
import platform
from pathlib import Path
from typing import Any, Optional

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from config import get_secrets_key_path, get_secrets_path

# Keep the original salt so previously encrypted local secrets remain readable.
APP_SALT = b"WebexTranscriptAssistant-v1-salt"
DEFAULT_LLM_CLIENT_URL = "https://chatgpt.com/"
LLM_CLIENT_CUSTOM_URLS_KEY = "llm_client_custom_urls"


def _legacy_machine_id() -> bytes:
    """
    Legacy machine-specific bytes used by older builds.
    Kept for one-way migration of previously encrypted secrets.
    """
    raw = platform.node().encode("utf-8", errors="replace") or b"localhost"
    import hashlib
    return hashlib.sha256(raw).digest()


def _legacy_derive_key() -> bytes:
    """Legacy derivation for backwards-compat decryption migration."""
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=APP_SALT,
        iterations=100000,
    )
    return kdf.derive(_legacy_machine_id())


def _get_or_create_key() -> bytes:
    _ensure_dir()
    key_path = get_secrets_key_path()
    if os.path.isfile(key_path):
        try:
            with open(key_path, "rb") as fh:
                key = fh.read().strip()
            # Validate the key format before using it.
            Fernet(key)
            return key
        except Exception:
            pass
    key = Fernet.generate_key()
    with open(key_path, "wb") as fh:
        fh.write(key)
    try:
        os.chmod(key_path, 0o600)
    except OSError:
        # Best effort only; some environments don't support chmod semantics.
        pass
    return key


def _get_fernet() -> Fernet:
    return Fernet(_get_or_create_key())


def _get_legacy_fernet() -> Fernet:
    from base64 import urlsafe_b64encode
    return Fernet(urlsafe_b64encode(_legacy_derive_key()))


def _ensure_dir() -> None:
    Path(get_secrets_path()).parent.mkdir(parents=True, exist_ok=True)


def _decode_secrets_payload(raw: bytes) -> dict[str, Any]:
    decoded = json.loads(raw.decode("utf-8"))
    return decoded if isinstance(decoded, dict) else {}


def _normalize_custom_urls(values: Any) -> list[str]:
    if not isinstance(values, list):
        return []
    normalized: list[str] = []
    seen: set[str] = set()
    for value in values:
        if not isinstance(value, str):
            continue
        candidate = value.strip()
        if not candidate:
            continue
        key = candidate.lower()
        if key in seen:
            continue
        seen.add(key)
        normalized.append(candidate)
    return normalized


def _normalize_loaded_data(data: dict[str, Any]) -> dict[str, Any]:
    if LLM_CLIENT_CUSTOM_URLS_KEY in data:
        data[LLM_CLIENT_CUSTOM_URLS_KEY] = _normalize_custom_urls(data.get(LLM_CLIENT_CUSTOM_URLS_KEY))
    return data


def load_secrets() -> dict[str, Any]:
    _ensure_dir()
    path = get_secrets_path()
    if not os.path.isfile(path):
        return {}
    try:
        with open(path, "rb") as f:
            encrypted = f.read()
    except Exception:
        return {}
    if not encrypted:
        return {}
    try:
        decrypted = _get_fernet().decrypt(encrypted)
        return _normalize_loaded_data(_decode_secrets_payload(decrypted))
    except Exception:
        # Attempt legacy decryption and migrate if successful.
        try:
            decrypted = _get_legacy_fernet().decrypt(encrypted)
            data = _normalize_loaded_data(_decode_secrets_payload(decrypted))
            save_secrets(data)
            return data
        except Exception:
            return {}


def save_secrets(data: dict[str, Any]) -> None:
    _ensure_dir()
    path = get_secrets_path()
    f = _get_fernet()
    normalized = _normalize_loaded_data(dict(data))
    payload = json.dumps(normalized, separators=(",", ":")).encode("utf-8")
    encrypted = f.encrypt(payload)
    with open(path, "wb") as fh:
        fh.write(encrypted)


def reset_all_data() -> None:
    save_secrets({})


def get_webex_domain() -> str:
    return load_secrets().get("webex_domain") or "cisco.webex.com"


def get_webex_bearer_token() -> Optional[str]:
    secrets = load_secrets()
    return secrets.get("webex_access_token") or secrets.get("webex_bearer_token") or None


def get_webex_refresh_token() -> Optional[str]:
    return load_secrets().get("webex_refresh_token") or None


def get_webex_client_id() -> Optional[str]:
    value = load_secrets().get("webex_client_id")
    if isinstance(value, str):
        normalized = value.strip()
        return normalized or None
    return None


def get_webex_client_secret() -> Optional[str]:
    value = load_secrets().get("webex_client_secret")
    if isinstance(value, str):
        normalized = value.strip()
        return normalized or None
    return None


def get_llm_client_url() -> str:
    value = load_secrets().get("llm_client_url")
    if isinstance(value, str) and value.strip():
        return value.strip()
    return DEFAULT_LLM_CLIENT_URL


def get_llm_client_custom_urls() -> list[str]:
    return _normalize_custom_urls(load_secrets().get(LLM_CLIENT_CUSTOM_URLS_KEY))


def update_secrets(
    webex_domain: Optional[str] = None,
    webex_bearer_token: Optional[str] = None,
    webex_access_token: Optional[str] = None,
    webex_refresh_token: Optional[str] = None,
    webex_client_id: Optional[str] = None,
    webex_client_secret: Optional[str] = None,
    webex_token_type: Optional[str] = None,
    webex_access_token_expires_in: Optional[int] = None,
    webex_refresh_token_expires_in: Optional[int] = None,
    llm_client_url: Optional[str] = None,
    llm_client_custom_urls: Optional[list[str]] = None,
) -> None:
    data = load_secrets()
    if webex_domain is not None:
        data["webex_domain"] = webex_domain
    if webex_bearer_token is not None:
        data["webex_bearer_token"] = webex_bearer_token
    if webex_access_token is not None:
        data["webex_access_token"] = webex_access_token
    if webex_refresh_token is not None:
        data["webex_refresh_token"] = webex_refresh_token
    if webex_client_id is not None:
        data["webex_client_id"] = webex_client_id.strip()
    if webex_client_secret is not None:
        data["webex_client_secret"] = webex_client_secret.strip()
    if webex_token_type is not None:
        data["webex_token_type"] = webex_token_type
    if webex_access_token_expires_in is not None:
        data["webex_access_token_expires_in"] = int(webex_access_token_expires_in)
    if webex_refresh_token_expires_in is not None:
        data["webex_refresh_token_expires_in"] = int(webex_refresh_token_expires_in)
    if llm_client_url is not None:
        data["llm_client_url"] = llm_client_url.strip() or DEFAULT_LLM_CLIENT_URL
    if llm_client_custom_urls is not None:
        data[LLM_CLIENT_CUSTOM_URLS_KEY] = _normalize_custom_urls(llm_client_custom_urls)
    save_secrets(data)


def clear_credentials() -> None:
    data = load_secrets()
    data.pop("webex_bearer_token", None)
    data.pop("webex_access_token", None)
    data.pop("webex_refresh_token", None)
    data.pop("webex_token_type", None)
    data.pop("webex_access_token_expires_in", None)
    data.pop("webex_refresh_token_expires_in", None)
    data["webex_domain"] = "cisco.webex.com"
    save_secrets(data)


def clear_webex_credentials() -> None:
    data = load_secrets()
    data.pop("webex_bearer_token", None)
    data.pop("webex_access_token", None)
    data.pop("webex_refresh_token", None)
    data.pop("webex_token_type", None)
    data.pop("webex_access_token_expires_in", None)
    data.pop("webex_refresh_token_expires_in", None)
    data.pop("webex_client_id", None)
    data.pop("webex_client_secret", None)
    data["webex_domain"] = "cisco.webex.com"
    save_secrets(data)
