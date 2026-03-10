"""
Build transcript artifact: MEETING, RECORDED (ET), PARTICIPANTS, TRANSCRIPT.
ET = America/New_York via zoneinfo.
"""
import re
from zoneinfo import ZoneInfo
from datetime import datetime
from typing import List, Optional

ET = ZoneInfo("America/New_York")


def format_recorded_et(utc_iso: str) -> str:
    """Convert UTC ISO string to YYYY-MM-DD hh:mm AM/PM ET."""
    try:
        dt = datetime.fromisoformat(utc_iso.replace("Z", "+00:00"))
        et = dt.astimezone(ET)
        return et.strftime("%Y-%m-%d %I:%M %p ET")
    except Exception:
        return utc_iso


def format_participants_from_report(participants: List[dict]) -> str:
    """
    participants: list of dicts with name/email or similar.
    Normalize to "First Last (email@domain.com)", de-dupe by lowercase email, group by domain, comma-separated.
    """
    seen_emails = set()
    seen_names = set()
    by_domain: dict[str, list[str]] = {}
    no_email_entries: list[str] = []
    for p in participants:
        email = (p.get("email") or p.get("Email") or "").strip().lower()
        name = (p.get("displayName") or p.get("name") or p.get("DisplayName") or email or "Unknown").strip()
        if email:
            if email in seen_emails:
                continue
            seen_emails.add(email)
            domain = email.split("@")[-1] if "@" in email else ""
            entry = f"{name} ({email})"
            by_domain.setdefault(domain, []).append(entry)
        else:
            normalized_name = " ".join(name.split()).lower()
            if not normalized_name or normalized_name in seen_names:
                continue
            seen_names.add(normalized_name)
            no_email_entries.append(name)
    # Single line, comma-separated (domain order arbitrary but stable)
    parts = []
    for domain in sorted(by_domain.keys()):
        parts.extend(by_domain[domain])
    parts.extend(no_email_entries)
    return ", ".join(parts)


def format_artifact(
    topic: str,
    recorded_utc: str,
    participants_line: str,
    transcript_body: str,
) -> str:
    """Produce full artifact text."""
    recorded_et = format_recorded_et(recorded_utc)
    lines = [
        f"MEETING: {topic}",
        f"RECORDED (ET): {recorded_et}",
        f"PARTICIPANTS: {participants_line}",
        "",
        "TRANSCRIPT",
        transcript_body,
    ]
    return "\n".join(lines)


def format_transcript_export(
    topic: str,
    recorded_utc: str,
    participants_line: str,
    transcript_body: str,
) -> str:
    """Produce transcript-focused export text without any prompt wrapper."""
    return format_artifact(topic, recorded_utc, participants_line, transcript_body)


def build_transcript_export_filename(topic: str, recorded_utc: str) -> str:
    """Return a filesystem-safe export filename matching the requested pattern."""
    recorded_et = format_recorded_et(recorded_utc) or "Not specified"
    safe_topic = _sanitize_filename_component(topic or "Meeting")
    safe_recorded_et = _sanitize_filename_component(recorded_et)
    return f"{safe_topic} (transcript) {safe_recorded_et}.txt"


def _sanitize_filename_component(value: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "-", value.strip())
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = cleaned.strip(" .-_")
    return cleaned or "Meeting"
