"""
Infer speaker names from transcript when participant report is unavailable.
MVP: heuristic - lines like "John Doe: ..." or "JOHN: ...", extract prefix before first ':', normalize, de-dupe.
"""
import re
from typing import List


def _looks_like_speaker_label(label: str) -> bool:
    """
    Heuristic guard to avoid sentence fragments being treated as names.
    Accept short person/device labels like "Masood Aleem" or "Callum Flynn Desk Pro".
    """
    compact = " ".join(label.split()).strip()
    if not compact:
        return False
    if len(compact) > 60:
        return False
    words = compact.split(" ")
    if len(words) > 6:
        return False
    if any(ch in compact for ch in [",", ";", "!", "?", "…"]):
        return False
    if compact.lower().startswith(("so ", "and ", "but ", "then ", "because ")):
        return False
    # Only allow name-like characters.
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 \-'\.]*", compact):
        return False
    # Require at least one alphabetic character and at least one upper-case starter token.
    if not re.search(r"[A-Za-z]", compact):
        return False
    if not any(token and token[0].isupper() for token in words):
        return False
    return True


def infer_speakers_from_transcript(transcript_text: str) -> List[str]:
    """
    Parse transcript lines for "Speaker: ..." pattern. Return sorted unique speaker names.
    """
    seen = set()
    speakers: List[str] = []
    for line in transcript_text.splitlines():
        line = line.strip()
        if not line:
            continue
        # First colon separates speaker from content
        idx = line.find(":")
        label = ""
        if idx > 0:
            label = line[:idx].strip()
        else:
            # WebVTT common pattern: "Speaker Name 00:01:03.580 --> 00:01:04.540"
            m = re.match(
                r"^(.+?)\s+\d{2}:\d{2}:\d{2}(?:\.\d+)?\s+-->\s+\d{2}:\d{2}:\d{2}(?:\.\d+)?$",
                line,
            )
            if m:
                label = m.group(1).strip()
            else:
                # Alternate transcript line pattern: 1 "Speaker Name" (123456789)
                m2 = re.match(r'^\d+\s+"([^"]+)"\s+\(\d+\)\s*$', line)
                if m2:
                    label = m2.group(1).strip()
        if not label:
            continue
        # Normalize: title case, collapse spaces
        label = " ".join(label.split())
        if not _looks_like_speaker_label(label):
            continue
        if not label or len(label) > 100:
            continue
        # Ignore timestamp fragments / numeric labels from VTT blocks.
        if not re.search(r"[A-Za-z]", label):
            continue
        if re.fullmatch(r"[\d:\.\-\s]+", label):
            continue
        # Simple title case
        normalized = label.title()
        key = normalized.lower()
        if key not in seen:
            seen.add(key)
            speakers.append(normalized)
    return sorted(speakers)


def format_inferred_participants(transcript_text: str) -> str:
    """Return comma-separated participants line for artifact (no emails)."""
    speakers = infer_speakers_from_transcript(transcript_text)
    return ", ".join(speakers) if speakers else "(speakers inferred from transcript)"
