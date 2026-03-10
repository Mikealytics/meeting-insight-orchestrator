export type Meeting = {
  meeting_id: string;
  topic: string;
  recorded_start_et?: string;
  recorded_start_utc?: string;
  recording_id?: string | null;
  recording_url?: string | null;
  recording_password?: string | null;
  transcript_cache_status: "cached" | "ready" | "not_cached" | "processing" | "unavailable" | "failed" | string;
  transcript_last_synced_at?: string | null;
  last_synced_at_utc?: string | null;
};

export type TranscriptStatusLabel = "Saved" | "Ready" | "Processing" | "Unavailable";

export function mapTranscriptStatus(status: string): TranscriptStatusLabel {
  const normalized = (status || "").toLowerCase();
  if (normalized === "cached") return "Saved";
  if (normalized === "processing") return "Processing";
  if (normalized === "failed" || normalized === "error" || normalized === "unavailable") return "Unavailable";
  return "Ready";
}

export function formatEtTimestamp(value?: string | null): string {
  if (!value) return "—";
  const input = value.trim();
  const date = new Date(input);

  if (!Number.isNaN(date.getTime())) {
    const datePart = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "America/New_York",
    }).format(date);
    const timePart = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "America/New_York",
    }).format(date);
    return `${datePart} · ${timePart} ET`;
  }

  const etMatch = input.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*(AM|PM)\s*ET$/i);
  if (etMatch) {
    const [, ymd, hm, ampm] = etMatch;
    const fallback = new Date(`${ymd}T${hm}:00`);
    if (!Number.isNaN(fallback.getTime())) {
      const datePart = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(fallback);
      return `${datePart} · ${hm} ${ampm.toUpperCase()} ET`;
    }
  }

  return input;
}

export function deriveRecordingUrl(m: Meeting): string | null {
  const row = m as Meeting & {
    playback_url?: string | null;
    playback_link?: string | null;
    recordingUrl?: string | null;
  };
  return row.recording_url || row.playback_url || row.playback_link || row.recordingUrl || null;
}

export function deriveRecordingPassword(m: Meeting): string | null {
  const row = m as Meeting & {
    playback_password?: string | null;
    recordingPassword?: string | null;
  };
  return row.recording_password || row.playback_password || row.recordingPassword || null;
}

export function deriveLastSyncedAt(m: Meeting): string | null {
  return m.transcript_last_synced_at || m.last_synced_at_utc || null;
}
