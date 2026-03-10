"""Meetings and transcript artifact API."""
from datetime import date, datetime, timezone, timedelta
from io import BytesIO
from typing import List, Optional
from zipfile import ZIP_DEFLATED, ZipFile
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, constr

import settings_store
from routers.prompt import DEFAULT_PROMPT_PLACEHOLDER
from webex_client import (
    list_recordings_with_status,
    get_meeting_transcript_with_diagnostics,
    get_participant_report_with_diagnostics,
    list_recordings_for_meeting,
    list_meeting_transcripts,
    get_recording_by_id,
)
from storage_sqlite import (
    get_cached_artifact,
    get_cached_transcript_record,
    get_meeting_from_cache,
    upsert_meeting_cache,
    save_transcript,
    delete_cached_artifact,
)
from transcript_formatter import (
    build_transcript_export_filename,
    format_artifact,
    format_participants_from_report,
    format_recorded_et,
    format_transcript_export,
)
from speaker_inference import format_inferred_participants

router = APIRouter()
MeetingId = constr(strip_whitespace=True, min_length=1, max_length=200)
ET_TZ = ZoneInfo("America/New_York")


class BulkTranscriptExportRequest(BaseModel):
    meeting_ids: List[MeetingId] = Field(..., min_items=1, max_items=200)


def _redact_diagnostics(value):
    if isinstance(value, dict):
        redacted = {}
        for key, inner in value.items():
            if key.lower() in {
                "download_url",
                "tracking_id",
                "selected_transcript_id",
                "meeting_id",
                "meetingid",
                "recording_id",
                "recordingid",
                "site_url",
                "siteurl",
            }:
                redacted[key] = "[redacted]"
            else:
                redacted[key] = _redact_diagnostics(inner)
        return redacted
    if isinstance(value, list):
        return [_redact_diagnostics(item) for item in value]
    return value


def _parse_iso_date(value: str, field_name: str) -> date:
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=f"{field_name} must use YYYY-MM-DD format.") from exc


def _parse_optional_iso_date(value: Optional[str], field_name: str) -> Optional[date]:
    if value is None:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    return _parse_iso_date(normalized, field_name)


def _days_to_range(days: int) -> tuple[date, date]:
    if days < 1:
        raise HTTPException(status_code=422, detail="days must be greater than 0.")
    today_et = datetime.now(ET_TZ).date()
    # Inclusive range: 30 days means [today-29, today].
    start = today_et - timedelta(days=days - 1)
    return start, today_et


def _resolve_requested_range(days: Optional[int], from_date: Optional[str], to_date: Optional[str]) -> tuple[Optional[date], Optional[date]]:
    if days is not None and days < 1:
        raise HTTPException(status_code=422, detail="days must be greater than 0.")

    requested_start = _parse_optional_iso_date(from_date, "from_date")
    requested_end = _parse_optional_iso_date(to_date, "to_date")
    if requested_start is not None and requested_end is not None and requested_start > requested_end:
        raise HTTPException(status_code=422, detail="from_date must be before or equal to to_date.")

    if requested_start is None and requested_end is None and days is not None:
        requested_start, requested_end = _days_to_range(days)
    return requested_start, requested_end


def _expand_query_window_for_webex(
    requested_start: Optional[date],
    requested_end: Optional[date],
) -> tuple[Optional[str], Optional[str]]:
    # Webex range interpretation can differ by timezone/exclusivity;
    # expand query window by one day and apply exact inclusive filtering locally.
    query_start = requested_start - timedelta(days=1) if requested_start else None
    query_end = requested_end + timedelta(days=1) if requested_end else None
    return (
        query_start.strftime("%Y-%m-%d") if query_start else None,
        query_end.strftime("%Y-%m-%d") if query_end else None,
    )


def _recording_start_et_date(start_utc: str) -> Optional[date]:
    raw = (start_utc or "").strip()
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(ET_TZ).date()


def _in_requested_date_window(recording_date: Optional[date], requested_start: Optional[date], requested_end: Optional[date]) -> bool:
    if requested_start is None and requested_end is None:
        return True
    if recording_date is None:
        return False
    if requested_start is not None and recording_date < requested_start:
        return False
    if requested_end is not None and recording_date > requested_end:
        return False
    return True


@router.get("")
def list_meetings(
    days: Optional[int] = 30,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    q: Optional[str] = None,
) -> dict:
    token = settings_store.get_webex_bearer_token()
    if not token:
        raise HTTPException(status_code=400, detail="Webex bearer token not configured")
    domain = settings_store.get_webex_domain()
    requested_start, requested_end = _resolve_requested_range(days, from_date, to_date)
    query_from_date, query_to_date = _expand_query_window_for_webex(requested_start, requested_end)
    raw, recordings_status, recordings_error = list_recordings_with_status(
        domain,
        token,
        from_date=query_from_date,
        to_date=query_to_date,
    )
    if recordings_status in (401, 403):
        detail = (
            "Unable to list Webex recordings for this account. "
            "Your OAuth token is missing required scope meeting:recordings_read, "
            "or your account lacks recording permissions. "
            "Update integration scopes and sign in again from Settings to refresh your token."
        )
        if recordings_error:
            detail = f"{detail} Webex: {recordings_error}"
        raise HTTPException(status_code=403, detail=detail)
    if recordings_status == 429:
        detail = "Webex rate limit reached while listing recordings. Please retry shortly."
        if recordings_error:
            detail = f"{detail} Webex: {recordings_error}"
        raise HTTPException(status_code=429, detail=detail)
    if recordings_status in (0,) or recordings_status >= 500:
        detail = "Webex recordings service is temporarily unavailable. Please retry."
        if recordings_error:
            detail = f"{detail} Webex: {recordings_error}"
        raise HTTPException(status_code=502, detail=detail)
    if recordings_status != 200:
        detail = "Unable to list Webex recordings."
        if recordings_error:
            detail = f"{detail} Webex: {recordings_error}"
        raise HTTPException(status_code=502, detail=detail)
    meetings_out = []
    for m in raw:
        meeting_id = m.get("meeting_id")
        if not meeting_id:
            continue
        topic = m.get("topic") or meeting_id
        start_utc = m.get("start_utc") or ""
        recording_et_date = _recording_start_et_date(start_utc)
        if not _in_requested_date_window(recording_et_date, requested_start, requested_end):
            continue
        recording_id = m.get("recording_id") or ""
        recording_url = m.get("recording_url")
        recording_password = m.get("recording_password")
        if recording_id and (not recording_url or not recording_password):
            full_recording = get_recording_by_id(domain, token, recording_id)
            if full_recording:
                recording_url = (
                    recording_url
                    or full_recording.get("playbackUrl")
                    or full_recording.get("playbackURL")
                    or full_recording.get("playbackLink")
                )
                recording_password = (
                    recording_password
                    or full_recording.get("password")
                    or full_recording.get("playbackPassword")
                    or full_recording.get("playbackAccessCode")
                    or full_recording.get("recordingPassword")
                )
        et_string = format_recorded_et(start_utc) if start_utc else ""
        # Cache status for compact PM-facing table rendering.
        cached = get_cached_artifact(meeting_id)
        if cached is not None:
            cache_status = "cached"
        elif not recording_id:
            cache_status = "failed"
        else:
            cache_status = "ready"
        # Optional keyword filter
        if q:
            ql = q.lower()
            if ql not in (topic or "").lower() and ql not in (meeting_id or "").lower() and ql not in (recording_id or "").lower():
                continue
        upsert_meeting_cache(meeting_id, recording_id or None, topic, start_utc, et_string)
        meetings_out.append({
            "meeting_id": meeting_id,
            "topic": topic,
            "recorded_start_utc": start_utc,
            "recorded_start_et": et_string,
            "recording_url": recording_url or None,
            "recording_password": recording_password or None,
            "transcript_cache_status": cache_status,
        })
    return {"meetings": meetings_out}


def _fetch_and_build_artifact(meeting_id: str) -> str:
    token = settings_store.get_webex_bearer_token()
    if not token:
        raise HTTPException(status_code=400, detail="Webex bearer token not configured")
    domain = settings_store.get_webex_domain()
    cached_meta = get_meeting_from_cache(meeting_id)
    topic = (cached_meta and cached_meta.get("topic")) or meeting_id
    recorded_utc = (cached_meta and cached_meta.get("recorded_start_utc")) or ""
    recording_id = (cached_meta and cached_meta.get("recording_id")) or None
    transcript_text, transcript_diag = get_meeting_transcript_with_diagnostics(
        domain, token, meeting_id, recording_id
    )
    if not transcript_text:
        raise HTTPException(
            status_code=404,
            detail="Webex does not have a transcript available for this meeting yet.",
        )
    participants_raw, participant_diag = get_participant_report_with_diagnostics(
        domain, token, meeting_id
    )
    if participants_raw:
        participants_line = format_participants_from_report(participants_raw)
        source_participants = "participant_report"
    else:
        participants_line = format_inferred_participants(transcript_text)
        source_participants = "speaker_inferred"
    artifact_text = format_artifact(topic, recorded_utc, participants_line, transcript_text)
    upsert_meeting_cache(meeting_id, recording_id, topic, recorded_utc, format_recorded_et(recorded_utc))
    save_transcript(meeting_id, artifact_text, transcript_text, participants_line, source_participants)
    return artifact_text


@router.get("/{meeting_id}/artifact")
def get_artifact(meeting_id: str) -> dict:
    cached = get_cached_artifact(meeting_id)
    if cached is not None:
        return {"artifact": cached}
    artifact = _fetch_and_build_artifact(meeting_id)
    return {"artifact": artifact}


@router.post("/{meeting_id}/artifact/regenerate")
def regenerate_artifact(meeting_id: str) -> dict:
    """
    Force rebuild of transcript artifact by bypassing cached transcript row.
    Useful when speaker inference or upstream transcript text changed.
    """
    delete_cached_artifact(meeting_id)
    artifact = _fetch_and_build_artifact(meeting_id)
    return {"artifact": artifact, "regenerated": True}


@router.get("/{meeting_id}/diagnostics")
def get_diagnostics(meeting_id: str) -> dict:
    """
    Read-only endpoint that helps troubleshoot transcript availability.
    Returns recording lookup, transcript lookup/download checks, and participant checks.
    """
    token = settings_store.get_webex_bearer_token()
    if not token:
        raise HTTPException(status_code=400, detail="Webex bearer token not configured")
    domain = settings_store.get_webex_domain()

    # Recording details for this meeting instance.
    recordings = list_recordings_for_meeting(domain, token, meeting_id)
    recording = recordings[0] if recordings else None
    recording_id = (recording or {}).get("id") or (recording or {}).get("recording_id")

    # Transcript checks.
    transcript_items = list_meeting_transcripts(domain, token, meeting_id)
    transcript_text, transcript_diag = get_meeting_transcript_with_diagnostics(
        domain, token, meeting_id, recording_id
    )

    # Participant checks.
    participants, participant_diag = get_participant_report_with_diagnostics(
        domain, token, meeting_id
    )

    return {
        "meeting_id": "[redacted]",
        "recording": {
            "found": bool(recording),
            "recording_id": "[redacted]" if recording_id else None,
            "status": (recording or {}).get("status"),
        },
        "transcript": {
            "items_count": len(transcript_items),
            "download_succeeded": bool(transcript_text),
            "download_chars": len(transcript_text or ""),
            "diagnostics": _redact_diagnostics(transcript_diag),
        },
        "participants": {
            "found": bool(participants),
            "count": len(participants or []),
            "diagnostics": _redact_diagnostics(participant_diag),
        },
    }


def _get_prompt_for_combined() -> str:
    from storage_sqlite import get_config
    user = get_config("user_prompt")
    if user:
        return user
    return get_config("default_prompt") or DEFAULT_PROMPT_PLACEHOLDER


def _build_combined_text(prompt: str, artifact: str) -> str:
    prompt = prompt.strip()
    artifact = artifact.strip()
    if not prompt:
        return artifact
    return f"{prompt}\n\n{artifact}\n>>"


def _get_or_build_transcript_record(meeting_id: str) -> dict:
    record = get_cached_transcript_record(meeting_id)
    if record is not None and (record.get("transcript_raw_text") or record.get("artifact_text")):
        return record
    _fetch_and_build_artifact(meeting_id)
    record = get_cached_transcript_record(meeting_id)
    if record is None:
        raise HTTPException(status_code=500, detail="Transcript export data unavailable")
    return record


def _dedupe_filename(filename: str, used_filenames: set[str]) -> str:
    if filename not in used_filenames:
        used_filenames.add(filename)
        return filename

    stem, dot, ext = filename.rpartition(".")
    if not dot:
        stem = filename
        ext = ""

    index = 2
    while True:
        candidate = f"{stem} ({index})"
        if ext:
            candidate = f"{candidate}.{ext}"
        if candidate not in used_filenames:
            used_filenames.add(candidate)
            return candidate
        index += 1


def _build_transcript_export_entry(meeting_id: str) -> tuple[str, str]:
    record = _get_or_build_transcript_record(meeting_id)
    cached_meta = get_meeting_from_cache(meeting_id) or {}
    topic = cached_meta.get("topic") or meeting_id
    recorded_utc = cached_meta.get("recorded_start_utc") or ""
    participants_line = (record.get("participants_text") or "").strip()
    transcript_body = (record.get("transcript_raw_text") or "").strip()

    if transcript_body:
        text = format_transcript_export(topic, recorded_utc, participants_line, transcript_body)
    else:
        text = (record.get("artifact_text") or "").strip()
    filename = build_transcript_export_filename(topic, recorded_utc)
    return filename, text


@router.get("/{meeting_id}/combined")
def get_combined(meeting_id: str) -> dict:
    prompt = _get_prompt_for_combined().strip()
    cached = get_cached_artifact(meeting_id)
    if cached is None:
        cached = _fetch_and_build_artifact(meeting_id)
    combined = _build_combined_text(prompt, cached)
    return {"text": combined}


@router.post("/export/transcripts")
def export_transcripts(body: BulkTranscriptExportRequest) -> StreamingResponse:
    unique_meeting_ids = list(dict.fromkeys(body.meeting_ids))
    archive_buffer = BytesIO()
    used_filenames: set[str] = set()

    with ZipFile(archive_buffer, mode="w", compression=ZIP_DEFLATED) as archive:
        for meeting_id in unique_meeting_ids:
            filename, text = _build_transcript_export_entry(meeting_id)
            archive.writestr(_dedupe_filename(filename, used_filenames), text.encode("utf-8"))

    archive_buffer.seek(0)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    headers = {
        "Content-Disposition": f'attachment; filename="meeting-transcripts-{timestamp}.zip"',
    }
    return StreamingResponse(archive_buffer, media_type="application/zip", headers=headers)
