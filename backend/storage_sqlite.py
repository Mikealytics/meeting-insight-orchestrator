"""
SQLite storage for meetings cache, transcripts, and app_config.
DB path: local Application Support directory for Meeting Insight Orchestrator.
No secrets stored in DB.
"""
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from config import get_db_path

_SCHEMA = """
CREATE TABLE IF NOT EXISTS meetings_cache (
    meeting_id TEXT PRIMARY KEY,
    recording_id TEXT,
    topic TEXT,
    recorded_start_utc TEXT,
    recorded_start_et_string TEXT,
    last_synced_at_utc TEXT
);

CREATE TABLE IF NOT EXISTS transcripts (
    meeting_id TEXT PRIMARY KEY REFERENCES meetings_cache(meeting_id),
    artifact_text TEXT NOT NULL,
    transcript_raw_text TEXT,
    participants_text TEXT,
    source_participants TEXT CHECK (source_participants IN ('participant_report', 'speaker_inferred', 'speaker_inferred_llm')),
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT
);

CREATE INDEX IF NOT EXISTS idx_meetings_recorded ON meetings_cache(recorded_start_utc);
"""


def _conn():
    path = get_db_path()
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _conn() as c:
        c.executescript(_SCHEMA)
        _migrate_transcripts_source_check(c)


def _migrate_transcripts_source_check(conn: sqlite3.Connection) -> None:
    """
    Allow new source_participants value without breaking existing local databases.
    """
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'transcripts'"
    ).fetchone()
    create_sql = (row["sql"] if row else "") or ""
    if "speaker_inferred_llm" in create_sql:
        return
    conn.execute("ALTER TABLE transcripts RENAME TO transcripts_old")
    conn.execute(
        """
        CREATE TABLE transcripts (
            meeting_id TEXT PRIMARY KEY REFERENCES meetings_cache(meeting_id),
            artifact_text TEXT NOT NULL,
            transcript_raw_text TEXT,
            participants_text TEXT,
            source_participants TEXT CHECK (source_participants IN ('participant_report', 'speaker_inferred', 'speaker_inferred_llm')),
            created_at_utc TEXT NOT NULL,
            updated_at_utc TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        INSERT INTO transcripts (
            meeting_id,
            artifact_text,
            transcript_raw_text,
            participants_text,
            source_participants,
            created_at_utc,
            updated_at_utc
        )
        SELECT
            meeting_id,
            artifact_text,
            transcript_raw_text,
            participants_text,
            CASE
                WHEN source_participants = 'participant_report' THEN 'participant_report'
                ELSE 'speaker_inferred'
            END,
            created_at_utc,
            updated_at_utc
        FROM transcripts_old
        """
    )
    conn.execute("DROP TABLE transcripts_old")


def get_meeting_from_cache(meeting_id: str) -> Optional[dict]:
    init_db()
    with _conn() as c:
        row = c.execute(
            "SELECT meeting_id, recording_id, topic, recorded_start_utc, recorded_start_et_string, last_synced_at_utc FROM meetings_cache WHERE meeting_id = ?",
            (meeting_id,),
        ).fetchone()
    if not row:
        return None
    return dict(row)


def upsert_meeting_cache(
    meeting_id: str,
    recording_id: Optional[str],
    topic: str,
    recorded_start_utc: str,
    recorded_start_et_string: str,
) -> None:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    with _conn() as c:
        c.execute(
            """
            INSERT INTO meetings_cache (meeting_id, recording_id, topic, recorded_start_utc, recorded_start_et_string, last_synced_at_utc)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(meeting_id) DO UPDATE SET
                recording_id = excluded.recording_id,
                topic = excluded.topic,
                recorded_start_utc = excluded.recorded_start_utc,
                recorded_start_et_string = excluded.recorded_start_et_string,
                last_synced_at_utc = excluded.last_synced_at_utc
            """,
            (meeting_id, recording_id or "", topic, recorded_start_utc, recorded_start_et_string, now),
        )


def get_cached_artifact(meeting_id: str) -> Optional[str]:
    init_db()
    with _conn() as c:
        row = c.execute("SELECT artifact_text FROM transcripts WHERE meeting_id = ?", (meeting_id,)).fetchone()
    return row["artifact_text"] if row else None


def get_cached_transcript_record(meeting_id: str) -> Optional[dict]:
    init_db()
    with _conn() as c:
        row = c.execute(
            """
            SELECT
                meeting_id,
                artifact_text,
                transcript_raw_text,
                participants_text,
                source_participants,
                created_at_utc,
                updated_at_utc
            FROM transcripts
            WHERE meeting_id = ?
            """,
            (meeting_id,),
        ).fetchone()
    return dict(row) if row else None


def delete_cached_artifact(meeting_id: str) -> None:
    init_db()
    with _conn() as c:
        c.execute("DELETE FROM transcripts WHERE meeting_id = ?", (meeting_id,))


def save_transcript(
    meeting_id: str,
    artifact_text: str,
    transcript_raw_text: Optional[str],
    participants_text: str,
    source_participants: str,
) -> None:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    with _conn() as c:
        c.execute(
            """
            INSERT INTO transcripts (meeting_id, artifact_text, transcript_raw_text, participants_text, source_participants, created_at_utc, updated_at_utc)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(meeting_id) DO UPDATE SET
                artifact_text = excluded.artifact_text,
                transcript_raw_text = excluded.transcript_raw_text,
                participants_text = excluded.participants_text,
                source_participants = excluded.source_participants,
                updated_at_utc = excluded.updated_at_utc
            """,
            (meeting_id, artifact_text, transcript_raw_text, participants_text, source_participants, now, now),
        )


def get_config(key: str) -> Optional[str]:
    init_db()
    with _conn() as c:
        row = c.execute("SELECT value FROM app_config WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else None


def set_config(key: str, value: Any) -> None:
    init_db()
    with _conn() as c:
        c.execute("INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, str(value) if value is not None else ""))


def clear_transcript_cache() -> None:
    init_db()
    with _conn() as c:
        c.execute("DELETE FROM transcripts")
        # Also clear cached meeting metadata so Meetings page behaves like first run.
        c.execute("DELETE FROM meetings_cache")


def clear_all_local_data() -> None:
    """
    Reset all local persisted app state to defaults.
    Includes cached meetings/transcripts and app-level config values (prompts).
    """
    init_db()
    with _conn() as c:
        c.execute("DELETE FROM transcripts")
        c.execute("DELETE FROM meetings_cache")
        c.execute("DELETE FROM app_config")
