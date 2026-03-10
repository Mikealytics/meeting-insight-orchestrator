"""App paths and constants."""
import os

APP_NAME = "MeetingInsightOrchestrator"
LEGACY_APP_NAME = "WebexTranscriptAssistant"


def _app_support_path(app_name: str) -> str:
    home = os.path.expanduser("~")
    return os.path.join(home, "Library", "Application Support", app_name)


def get_app_support_dir() -> str:
    """
    Return the macOS Application Support directory for this app.

    Existing local installs may still have data stored under the legacy
    application name; keep using that folder if it already exists so earlier
    saved prompts and encrypted credentials continue to work.
    """
    preferred_path = _app_support_path(APP_NAME)
    legacy_path = _app_support_path(LEGACY_APP_NAME)
    if os.path.isdir(legacy_path) and not os.path.isdir(preferred_path):
        return legacy_path

    try:
        os.makedirs(preferred_path, exist_ok=True)
        return preferred_path
    except (PermissionError, OSError):
        if os.path.isdir(legacy_path):
            return legacy_path
        # Fallback for read-only or sandbox environments
        cwd = os.path.dirname(os.path.abspath(__file__))
        fallback = os.path.join(cwd, ".data", APP_NAME)
        os.makedirs(fallback, exist_ok=True)
        return fallback


def get_db_path() -> str:
    return os.path.join(get_app_support_dir(), "app.db")


def get_secrets_path() -> str:
    return os.path.join(get_app_support_dir(), "secrets.enc.json")


def get_secrets_key_path() -> str:
    return os.path.join(get_app_support_dir(), "secrets.key")
