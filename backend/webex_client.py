"""
Webex API client. Uses https://webexapis.com/v1 (official API base).
Bearer token = Personal Access Token or OAuth token.
Ref: https://developer.webex.com/docs/api/v1/
"""
import httpx
from typing import Any, Optional
import re

WEBEX_API_BASE = "https://webexapis.com/v1"


def _headers(bearer_token: str) -> dict:
    return {"Authorization": f"Bearer {bearer_token}"}


def exchange_oauth_code(
    client_id: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
) -> tuple[Optional[dict[str, Any]], int, str]:
    """Exchange authorization code for Webex access and refresh tokens."""
    payload = {
        "grant_type": "authorization_code",
        "client_id": client_id,
        "client_secret": client_secret,
        "code": code,
        "redirect_uri": redirect_uri,
    }
    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                f"{WEBEX_API_BASE}/access_token",
                data=payload,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        if resp.status_code != 200:
            return None, resp.status_code, "Unable to exchange OAuth code for token."
        data = resp.json() if resp.content else {}
        return {
            "access_token": data.get("access_token"),
            "refresh_token": data.get("refresh_token"),
            "expires_in": data.get("expires_in"),
            "refresh_token_expires_in": data.get("refresh_token_expires_in"),
            "token_type": data.get("token_type"),
            "scope": data.get("scope"),
        }, 200, ""
    except Exception:
        return None, 0, "Unable to reach Webex token endpoint."


def refresh_oauth_token(
    client_id: str,
    client_secret: str,
    refresh_token: str,
) -> tuple[Optional[dict[str, Any]], int, str]:
    """Refresh Webex OAuth access token using refresh token."""
    payload = {
        "grant_type": "refresh_token",
        "client_id": client_id,
        "client_secret": client_secret,
        "refresh_token": refresh_token,
    }
    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                f"{WEBEX_API_BASE}/access_token",
                data=payload,
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        if resp.status_code != 200:
            return None, resp.status_code, "Unable to refresh Webex token."
        data = resp.json() if resp.content else {}
        return {
            "access_token": data.get("access_token"),
            "refresh_token": data.get("refresh_token"),
            "expires_in": data.get("expires_in"),
            "refresh_token_expires_in": data.get("refresh_token_expires_in"),
            "token_type": data.get("token_type"),
            "scope": data.get("scope"),
        }, 200, ""
    except Exception:
        return None, 0, "Unable to reach Webex token endpoint."


def _extract_error_detail(resp: httpx.Response) -> str:
    """Best-effort extraction of Webex API error details without throwing."""
    try:
        data = resp.json()
        detail = data.get("message") or data.get("detail")
        if detail:
            return str(detail)
        errors = data.get("errors") or []
        if errors and isinstance(errors, list):
            return str(errors[0].get("description") or "")
    except Exception:
        pass
    return (resp.text or "").strip()[:300]


def _extract_recording_access_fields(recording_obj: dict[str, Any]) -> tuple[Optional[str], Optional[str]]:
    """Best-effort extraction of playback URL and password from recording payload."""
    playback_url = (
        recording_obj.get("playbackUrl")
        or recording_obj.get("playbackURL")
        or recording_obj.get("playbackLink")
        or recording_obj.get("url")
    )
    password = (
        recording_obj.get("password")
        or recording_obj.get("playbackPassword")
        or recording_obj.get("playbackAccessCode")
        or recording_obj.get("recordingPassword")
    )
    return playback_url, password


def _extract_next_link(link_header: Optional[str]) -> Optional[str]:
    """Parse RFC5988 Link header and return rel=next URL when present."""
    if not link_header:
        return None
    # Example: <https://webexapis.com/v1/...>; rel="next"
    parts = [p.strip() for p in link_header.split(",")]
    for part in parts:
        if 'rel="next"' in part or "rel=next" in part:
            m = re.search(r"<([^>]+)>", part)
            if m:
                return m.group(1)
    return None


def test_webex_connection(_domain: str, bearer_token: str) -> tuple[bool, int, str]:
    """Validate token via GET /people/me."""
    try:
        with httpx.Client(timeout=10.0) as client:
            r = client.get(f"{WEBEX_API_BASE}/people/me", headers=_headers(bearer_token))
        if r.status_code == 200:
            return True, r.status_code, "Success"
        if r.status_code in (401, 403):
            return False, r.status_code, "Webex authentication failed. Verify your bearer token."
        if r.status_code == 429:
            return False, r.status_code, "Webex rate limit reached. Try again shortly."
        return False, r.status_code, "Unable to validate Webex connection."
    except Exception:
        return False, 0, "Unable to reach Webex API."


def get_webex_profile(_domain: str, bearer_token: str) -> tuple[Optional[dict[str, Any]], int, str]:
    """Fetch authenticated user profile from GET /people/me."""
    try:
        with httpx.Client(timeout=10.0) as client:
            r = client.get(f"{WEBEX_API_BASE}/people/me", headers=_headers(bearer_token))
        if r.status_code != 200:
            if r.status_code in (401, 403):
                return None, r.status_code, "Webex authentication failed."
            if r.status_code == 429:
                return None, r.status_code, "Webex rate limit reached."
            return None, r.status_code, "Unable to fetch Webex profile."
        payload = r.json() if r.content else {}
        return {
            "displayName": payload.get("displayName"),
            "firstName": payload.get("firstName"),
            "lastName": payload.get("lastName"),
            "emails": payload.get("emails") or [],
            "avatar": payload.get("avatar"),
        }, r.status_code, ""
    except Exception:
        return None, 0, "Unable to reach Webex API."


def list_recordings(
    _domain: str,
    bearer_token: str,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    max_results: int = 100,
) -> list[dict]:
    """
    Convenience wrapper for callers that only need recording items.
    See list_recordings_with_status for HTTP status/error diagnostics.
    """
    items, _, _ = list_recordings_with_status(
        _domain=_domain,
        bearer_token=bearer_token,
        from_date=from_date,
        to_date=to_date,
        max_results=max_results,
    )
    return items


def list_recordings_with_status(
    _domain: str,
    bearer_token: str,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    max_results: int = 100,
) -> tuple[list[dict], int, str]:
    """
    GET /recordings - List recordings (each has meetingId = instance ID, id = recording id).
    Query params: from (YYYY-MM-DD), to (YYYY-MM-DD), max.
    Use this as the source for "meetings" so we have the right meetingId for transcripts.
    """
    params: dict[str, Any] = {"max": max_results}
    if from_date:
        params["from"] = from_date
    if to_date:
        params["to"] = to_date
    out: list[dict] = []
    try:
        with httpx.Client(timeout=30.0) as client:
            r = client.get(
                f"{WEBEX_API_BASE}/recordings",
                headers=_headers(bearer_token),
                params=params,
            )
        if r.status_code != 200:
            return [], r.status_code, _extract_error_detail(r)
        data = r.json()
        items = data.get("items") or []
        for rec in items:
            # meetingId here is the instance ID (needed for meetingTranscripts)
            meeting_id = rec.get("meetingId")
            if not meeting_id:
                continue
            recording_url, recording_password = _extract_recording_access_fields(rec)
            out.append({
                "meeting_id": meeting_id,
                "recording_id": rec.get("id"),
                "topic": rec.get("topic") or meeting_id,
                "start_utc": rec.get("timeRecorded") or rec.get("createTime") or "",
                "host_email": rec.get("hostEmail"),
                "recording_url": recording_url,
                "recording_password": recording_password,
            })
    except Exception:
        return [], 0, "Unable to reach Webex recordings API."
    return out, 200, ""


def list_meetings(
    domain: str,
    bearer_token: str,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    max_results: int = 100,
) -> list[dict]:
    """List recorded meetings from GET /recordings (so we have instance IDs for transcript)."""
    return list_recordings(domain, bearer_token, from_date, to_date, max_results)


def list_recordings_for_meeting(
    _domain: str,
    bearer_token: str,
    meeting_id: str,
) -> list[dict]:
    """GET /recordings?meetingId=... (for a single meeting instance)."""
    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.get(
                f"{WEBEX_API_BASE}/recordings",
                headers=_headers(bearer_token),
                params={"meetingId": meeting_id},
            )
        if r.status_code != 200:
            return []
        data = r.json()
        items = data.get("items") or []
        return [{"recording_id": x.get("id"), **x} for x in items]
    except Exception:
        return []


def get_recording_by_id(
    _domain: str,
    bearer_token: str,
    recording_id: str,
) -> Optional[dict]:
    """GET /recordings/{recordingId} for full playback/access metadata."""
    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.get(
                f"{WEBEX_API_BASE}/recordings/{recording_id}",
                headers=_headers(bearer_token),
            )
        if r.status_code != 200:
            return None
        return r.json()
    except Exception:
        return None


def list_meeting_transcripts(
    _domain: str,
    bearer_token: str,
    meeting_id: str,
) -> list[dict]:
    """GET /meetingTranscripts?meetingId=... (meetingId = instance ID from recording)."""
    try:
        with httpx.Client(timeout=15.0) as client:
            r = client.get(
                f"{WEBEX_API_BASE}/meetingTranscripts",
                headers=_headers(bearer_token),
                params={"meetingId": meeting_id},
            )
        if r.status_code != 200:
            return []
        data = r.json()
        return data.get("items") or []
    except Exception:
        return []


def get_meeting_transcript_with_diagnostics(
    _domain: str,
    bearer_token: str,
    meeting_id: str,
    recording_id: Optional[str] = None,
) -> tuple[Optional[str], dict]:
    """
    Returns:
      (transcript_text_or_none, diagnostics)
    diagnostics includes transcript lookup and download details.
    """
    diagnostics: dict[str, Any] = {
        "meeting_id": meeting_id,
        "recording_id": recording_id,
        "path_used": None,
        "transcript_lookup": {
            "http_status": None,
            "item_count": 0,
            "tracking_id": None,
            "error": None,
            "selected_transcript_id": None,
            "download_url": None,
        },
        "recording_fallback": {
            "recording_status": None,
            "tracking_id": None,
            "transcript_link_present": False,
            "download_url": None,
            "error": None,
        },
        "transcript_download": {
            "http_status": None,
            "bytes": 0,
            "error": None,
        },
    }

    # 1) Lookup transcript metadata for this meeting instance ID.
    lookup_url = f"{WEBEX_API_BASE}/meetingTranscripts"
    try:
        with httpx.Client(timeout=20.0) as client:
            lookup_resp = client.get(
                lookup_url,
                headers=_headers(bearer_token),
                params={"meetingId": meeting_id},
            )
        diagnostics["transcript_lookup"]["http_status"] = lookup_resp.status_code
        diagnostics["transcript_lookup"]["tracking_id"] = lookup_resp.headers.get("trackingId")
        if lookup_resp.status_code != 200:
            diagnostics["transcript_lookup"]["error"] = _extract_error_detail(lookup_resp)
            # Continue to recording fallback if recording_id exists.
            items = []
        else:
            items = (lookup_resp.json().get("items") or [])
            diagnostics["transcript_lookup"]["item_count"] = len(items)
    except Exception as e:
        diagnostics["transcript_lookup"]["error"] = f"Lookup exception: {e}"
        items = []

    # Preferred path: transcript objects API.
    download_url = None
    if items:
        first = items[0]
        tid = first.get("id")
        diagnostics["transcript_lookup"]["selected_transcript_id"] = tid
        download_url = first.get("txtDownloadLink")
        if not download_url and tid:
            download_url = (
                f"{WEBEX_API_BASE}/meetingTranscripts/{tid}/download"
                f"?meetingId={meeting_id}&format=txt"
            )
        diagnostics["transcript_lookup"]["download_url"] = download_url
        if not download_url:
            diagnostics["transcript_lookup"]["error"] = "Transcript item found but no download URL available."
    else:
        diagnostics["transcript_lookup"]["error"] = (
            diagnostics["transcript_lookup"]["error"]
            or "No transcript items returned by Webex API for this meetingId."
        )

    # Fallback path: recording temporary transcript link.
    if not download_url and recording_id:
        rec_url = f"{WEBEX_API_BASE}/recordings/{recording_id}"
        try:
            with httpx.Client(timeout=20.0) as client:
                rec_resp = client.get(rec_url, headers=_headers(bearer_token))
            diagnostics["recording_fallback"]["recording_status"] = rec_resp.status_code
            diagnostics["recording_fallback"]["tracking_id"] = rec_resp.headers.get("trackingId")
            if rec_resp.status_code == 200:
                rec_obj = rec_resp.json()
                tmp_links = rec_obj.get("temporaryDirectDownloadLinks") or {}
                rec_transcript_link = tmp_links.get("transcriptDownloadLink")
                diagnostics["recording_fallback"]["transcript_link_present"] = bool(rec_transcript_link)
                diagnostics["recording_fallback"]["download_url"] = rec_transcript_link
                if rec_transcript_link:
                    download_url = rec_transcript_link
                else:
                    diagnostics["recording_fallback"]["error"] = (
                        "Recording found but no temporary transcript download link present."
                    )
            else:
                diagnostics["recording_fallback"]["error"] = _extract_error_detail(rec_resp)
        except Exception as e:
            diagnostics["recording_fallback"]["error"] = f"Fallback exception: {e}"

    if not download_url:
        return None, diagnostics

    # 2) Download transcript content.
    try:
        with httpx.Client(timeout=60.0) as client:
            download_resp = client.get(download_url, headers=_headers(bearer_token))
        diagnostics["transcript_download"]["http_status"] = download_resp.status_code
        if download_resp.status_code != 200:
            diagnostics["transcript_download"]["error"] = _extract_error_detail(download_resp)
            return None, diagnostics
        text = download_resp.text or ""
        diagnostics["transcript_download"]["bytes"] = len(text.encode("utf-8", errors="ignore"))
        if not text.strip():
            diagnostics["transcript_download"]["error"] = "Transcript download succeeded but content is empty."
            return None, diagnostics
        diagnostics["path_used"] = (
            "meetingTranscripts"
            if diagnostics["transcript_lookup"]["item_count"] > 0
            else "recordingTemporaryDirectLink"
        )
        return text, diagnostics
    except Exception as e:
        diagnostics["transcript_download"]["error"] = f"Download exception: {e}"
        return None, diagnostics


def get_meeting_transcript(
    _domain: str,
    bearer_token: str,
    meeting_id: str,
    recording_id: Optional[str] = None,
) -> Optional[str]:
    """
    Get transcript text: list meetingTranscripts by meetingId (instance ID),
    then GET the download URL (txtDownloadLink or /download?format=txt).
    """
    text, _ = get_meeting_transcript_with_diagnostics(
        _domain=_domain,
        bearer_token=bearer_token,
        meeting_id=meeting_id,
        recording_id=recording_id,
    )
    return text


def get_participant_report(
    _domain: str,
    bearer_token: str,
    meeting_id: str,
) -> Optional[list[dict]]:
    """Try meeting participants or report API if available."""
    items, _ = get_participant_report_with_diagnostics(_domain, bearer_token, meeting_id)
    return items


def get_participant_report_with_diagnostics(
    _domain: str,
    bearer_token: str,
    meeting_id: str,
) -> tuple[Optional[list[dict]], dict]:
    """
    Try participant report endpoints and return diagnostics:
      {
        attempts: [{path, status, item_count, tracking_id, error}],
        selected_path: str | None
      }
    """
    diagnostics: dict[str, Any] = {"attempts": [], "selected_path": None}
    paths = ["/meetingParticipants", "/meeting/participants"]

    try:
        with httpx.Client(timeout=20.0) as client:
            for path in paths:
                status = None
                item_count = 0
                tracking_id = None
                error = None
                try:
                    first_url = f"{WEBEX_API_BASE}{path}"
                    params = {"meetingId": meeting_id, "max": 100}
                    aggregated: list[dict] = []
                    page_count = 0
                    next_url: Optional[str] = None
                    current_params: Optional[dict] = params
                    while True:
                        page_count += 1
                        if next_url:
                            resp = client.get(next_url, headers=_headers(bearer_token))
                        else:
                            resp = client.get(first_url, headers=_headers(bearer_token), params=current_params)
                        status = resp.status_code
                        tracking_id = resp.headers.get("trackingId")
                        if resp.status_code != 200:
                            error = _extract_error_detail(resp)
                            break
                        data = resp.json()
                        page_items = data.get("items") or data.get("participants") or []
                        if isinstance(page_items, list):
                            aggregated.extend(page_items)
                        next_url = _extract_next_link(resp.headers.get("Link"))
                        if not next_url:
                            break
                    # De-duplicate participants by best-available key.
                    deduped: list[dict] = []
                    seen: set[str] = set()
                    for p in aggregated:
                        email = (p.get("email") or "").strip().lower()
                        name = (p.get("displayName") or p.get("name") or "").strip().lower()
                        pid = str(p.get("id") or "").strip()
                        key = email or pid or name
                        if not key:
                            key = str(len(deduped))
                        if key in seen:
                            continue
                        seen.add(key)
                        deduped.append(p)
                    item_count = len(deduped)
                    diagnostics["attempts"].append(
                        {
                            "path": path,
                            "status": status,
                            "item_count": item_count,
                            "tracking_id": tracking_id,
                            "pages_fetched": page_count,
                            "error": error,
                        }
                    )
                    if item_count:
                        diagnostics["selected_path"] = path
                        return deduped, diagnostics
                except Exception as e:
                    error = f"Exception: {e}"

                diagnostics["attempts"].append(
                    {
                        "path": path,
                        "status": status,
                        "item_count": item_count,
                        "tracking_id": tracking_id,
                        "error": error,
                    }
                )
    except Exception:
        pass

    return None, diagnostics
