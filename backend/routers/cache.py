"""Cache management API."""
from fastapi import APIRouter

from storage_sqlite import clear_transcript_cache

router = APIRouter()


@router.post("/clear-transcripts")
def clear_transcripts() -> dict:
    clear_transcript_cache()
    return {"ok": True}
