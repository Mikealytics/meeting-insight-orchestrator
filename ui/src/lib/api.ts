import type { Meeting } from "@/lib/meetings";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8765/api").replace(/\/$/, "");

type SettingsResponse = {
  webex_domain: string;
  webex_token_present: boolean;
  webex_oauth_client_id_present: boolean;
  webex_oauth_client_secret_present: boolean;
  llm_client_url: string;
  llm_client_custom_urls: string[];
};

type WebexProfileResponse = {
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  emails?: string[] | null;
  avatar?: string | null;
};

type MeetingsQuery = { days?: number; from?: string; to?: string; q?: string };
type MeetingsResponse = { meetings: Meeting[] };
type ArtifactResponse = { artifact?: string; regenerated?: boolean };
type CombinedResponse = { text?: string };
type PromptResponse = { prompt?: string };
type WebexOAuthConfigResponse = {
  configured: boolean;
  missing: string[];
  redirect_uri: string;
};
type DiagnosticsResponse = {
  meeting_id?: string;
  recording?: {
    found?: boolean;
    recording_id?: string | null;
  };
  transcript?: {
    items_count?: number;
    download_succeeded?: boolean;
    diagnostics?: {
      transcript_lookup?: {
        http_status?: number | null;
        error?: string | null;
      };
      transcript_download?: {
        http_status?: number | null;
        error?: string | null;
      };
    };
  };
  participants?: {
    found?: boolean;
    count?: number;
    diagnostics?: {
      selected_path?: string | null;
    };
  };
};

async function parseError(r: Response): Promise<Error> {
  try {
    const data = await r.json();
    if (typeof data?.detail === "string") return new Error(data.detail);
    if (Array.isArray(data?.detail) && data.detail.length) {
      return new Error(String(data.detail[0]?.msg ?? r.statusText));
    }
  } catch {
    // Fall back to text parsing below.
  }

  try {
    const text = await r.text();
    if (!text) return new Error(r.statusText);
    // Handle raw JSON error text like: {"detail":"..."}
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed?.detail === "string") return new Error(parsed.detail);
    } catch {
      // keep original text
    }
    return new Error(text);
  } catch {
    return new Error(r.statusText);
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API_BASE}${path}`, init);
  if (!r.ok) throw await parseError(r);
  return r.json() as Promise<T>;
}

export async function getSettings(): Promise<SettingsResponse> {
  return requestJson<SettingsResponse>("/settings");
}

export async function postSettings(body: {
  webex_bearer_token?: string;
  webex_client_id?: string;
  webex_client_secret?: string;
  llm_client_url?: string;
  llm_client_custom_urls?: string[];
}) {
  return requestJson<{ ok: boolean }>("/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function clearWebexCredentials() {
  return requestJson<{ ok: boolean }>("/settings/clear-webex-credentials", { method: "POST" });
}

export async function resetAllData() {
  return requestJson<{ ok: boolean }>("/settings/reset-all-data", { method: "POST" });
}

export async function testWebex() {
  const r = await fetch(`${API_BASE}/test/webex`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.detail || r.statusText);
  return data;
}

export async function getWebexProfile(): Promise<WebexProfileResponse> {
  return requestJson<WebexProfileResponse>("/test/me");
}

export async function getMeetings(params: MeetingsQuery): Promise<MeetingsResponse> {
  const sp = new URLSearchParams();
  if (params.days != null) sp.set("days", String(params.days));
  if (params.from) sp.set("from_date", params.from);
  if (params.to) sp.set("to_date", params.to);
  if (params.q) sp.set("q", params.q);
  return requestJson<MeetingsResponse>(`/meetings?${sp}`);
}

export async function getArtifact(meetingId: string): Promise<ArtifactResponse> {
  return requestJson<ArtifactResponse>(`/meetings/${encodeURIComponent(meetingId)}/artifact`);
}

export async function regenerateArtifact(meetingId: string): Promise<ArtifactResponse> {
  return requestJson<ArtifactResponse>(`/meetings/${encodeURIComponent(meetingId)}/artifact/regenerate`, {
    method: "POST",
  });
}

export async function getCombined(meetingId: string): Promise<CombinedResponse> {
  return requestJson<CombinedResponse>(`/meetings/${encodeURIComponent(meetingId)}/combined`);
}

export async function exportTranscriptZip(meetingIds: string[]) {
  const r = await fetch(`${API_BASE}/meetings/export/transcripts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meeting_ids: meetingIds }),
  });
  if (!r.ok) throw await parseError(r);
  return {
    blob: await r.blob(),
    filename: r.headers.get("Content-Disposition") || "",
  };
}

export async function getMeetingDiagnostics(meetingId: string): Promise<DiagnosticsResponse> {
  return requestJson<DiagnosticsResponse>(`/meetings/${encodeURIComponent(meetingId)}/diagnostics`);
}

export async function getPrompt(): Promise<PromptResponse> {
  return requestJson<PromptResponse>("/prompt");
}

export async function savePrompt(prompt: string) {
  return requestJson<PromptResponse>("/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
}

export async function resetPrompt() {
  return requestJson<PromptResponse>("/prompt/reset", { method: "POST" });
}

export async function clearTranscriptCache() {
  return requestJson<{ ok: boolean }>("/cache/clear-transcripts", { method: "POST" });
}

export function getWebexOAuthStartUrl(): string {
  return `${API_BASE}/auth/webex/start`;
}

export async function getWebexOAuthConfig(): Promise<WebexOAuthConfigResponse> {
  return requestJson<WebexOAuthConfigResponse>("/auth/webex/config");
}
