"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  getArtifact,
  regenerateArtifact,
  getCombined,
  getMeetingDiagnostics,
  getPrompt,
  getSettings,
  savePrompt,
  resetPrompt,
} from "@/lib/api";
import { CardSection } from "@/components/CardSection";
import { DEFAULT_LLM_CLIENT_URL } from "@/lib/constants";
import { toErrorMessage } from "@/lib/error";

function parseArtifactMeta(text: string): { title: string; recordedEt: string } {
  const firstLine = text.split("\n")[0] || "";
  const secondLine = text.split("\n")[1] || "";
  return {
    title: firstLine.startsWith("MEETING: ") ? firstLine.slice("MEETING: ".length) : "",
    recordedEt: secondLine.startsWith("RECORDED (ET): ") ? secondLine.slice("RECORDED (ET): ".length) : "",
  };
}

function sanitizeFilenameSegment(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase();
}

function buildTranscriptFilename(title: string, recordedEt: string): string {
  const safeTitle = sanitizeFilenameSegment(title || "meeting-transcript");
  const safeDate = sanitizeFilenameSegment(recordedEt.replace(/\s*ET$/i, ""));
  return `${safeTitle}${safeDate ? `-${safeDate}` : ""}.txt`;
}

function formatMeetingWorkspaceError(error: unknown, fallback: string): string {
  const message = toErrorMessage(error, fallback);
  const normalized = message.toLowerCase();

  if (normalized.includes("transcript available")) {
    return "Webex does not have a transcript available for this meeting yet.";
  }
  if (normalized.includes("bearer token not configured")) {
    return "Connect Webex in Settings before opening a transcript workspace.";
  }
  if (normalized.includes("authentication failed")) {
    return "Your Webex connection needs attention. Reconnect in Settings and try again.";
  }
  if (normalized.includes("rate limit")) {
    return "Webex is rate-limiting transcript retrieval. Wait a minute and retry.";
  }
  if (normalized.includes("temporarily unavailable") || normalized.includes("unable to reach webex")) {
    return "Webex is temporarily unavailable. Retry now or try again shortly.";
  }
  return message;
}

export default function MeetingWorkspacePage() {
  const params = useParams();
  const meetingId = (params?.id as string) || "";
  const [promptText, setPromptText] = useState("");
  const [artifact, setArtifact] = useState("");
  const [title, setTitle] = useState("");
  const [recordedEt, setRecordedEt] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [promptSaved, setPromptSaved] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [llmClientUrl, setLlmClientUrl] = useState(DEFAULT_LLM_CLIENT_URL);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const actionFeedbackTimerRef = useRef<number | null>(null);

  const showActionFeedback = useCallback((type: "success" | "error", message: string) => {
    if (actionFeedbackTimerRef.current !== null) {
      window.clearTimeout(actionFeedbackTimerRef.current);
    }
    setActionFeedback({ type, message });
    actionFeedbackTimerRef.current = window.setTimeout(() => {
      setActionFeedback(null);
      actionFeedbackTimerRef.current = null;
    }, 2200);
  }, []);

  const loadPrompt = useCallback(async () => {
    try {
      const res = await getPrompt();
      setPromptText(res.prompt || "");
    } catch {
      setPromptText("");
    }
  }, []);

  const loadArtifact = useCallback(async () => {
    if (!meetingId) return;
    setError(null);
    setDiagnostics(null);
    setLoading(true);
    try {
      const res = await getArtifact(meetingId);
      const text = (res as { artifact?: string }).artifact || "";
      setArtifact(text);
      const meta = parseArtifactMeta(text);
      setTitle(meta.title);
      setRecordedEt(meta.recordedEt);
    } catch (e) {
      setError(formatMeetingWorkspaceError(e, "Transcript unavailable"));
      setArtifact("");
    } finally {
      setLoading(false);
    }
  }, [meetingId]);

  useEffect(() => {
    loadPrompt();
  }, [loadPrompt]);

  useEffect(() => {
    getSettings()
      .then((res) => setLlmClientUrl(res.llm_client_url || DEFAULT_LLM_CLIENT_URL))
      .catch(() => setLlmClientUrl(DEFAULT_LLM_CLIENT_URL));
  }, []);

  useEffect(() => {
    loadArtifact();
  }, [loadArtifact]);

  useEffect(
    () => () => {
      if (actionFeedbackTimerRef.current !== null) {
        window.clearTimeout(actionFeedbackTimerRef.current);
      }
    },
    [],
  );

  const handleSavePrompt = async () => {
    try {
      await savePrompt(promptText);
      setPromptSaved(true);
      setTimeout(() => setPromptSaved(false), 2000);
    } catch (e) {
      setError(formatMeetingWorkspaceError(e, "Failed to save prompt."));
    }
  };

  const handleResetPrompt = async () => {
    try {
      await resetPrompt();
      await loadPrompt();
    } catch (e) {
      setError(formatMeetingWorkspaceError(e, "Failed to reset prompt."));
    }
  };

  const handleCopyAndOpenLlmClient = async () => {
    try {
      const res = await getCombined(meetingId);
      const text = (res as { text?: string }).text || "";
      await navigator.clipboard.writeText(text);
      const url = new URL(llmClientUrl || DEFAULT_LLM_CLIENT_URL);
      const opened = window.open(url.toString(), "_blank", "noopener,noreferrer");
      if (!opened) {
        throw new Error("Could not open LLM client window. Please allow pop-ups for this site.");
      }
      showActionFeedback("success", "Copied to clipboard and opened your LLM client.");
    } catch (e) {
      showActionFeedback("error", formatMeetingWorkspaceError(e, "Failed to copy or open the LLM client."));
    }
  };

  const handleDownloadTxt = async () => {
    try {
      const res = await getCombined(meetingId);
      const text = (res as { text?: string }).text || "";
      const blob = new Blob([text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = buildTranscriptFilename(title, recordedEt);
      a.click();
      URL.revokeObjectURL(url);
      showActionFeedback("success", "Downloaded transcript package.");
    } catch (e) {
      showActionFeedback("error", formatMeetingWorkspaceError(e, "Failed to download."));
    }
  };

  const handleCopyTranscriptOnly = async () => {
    try {
      await navigator.clipboard.writeText(artifact);
      showActionFeedback("success", "Copied transcript to clipboard.");
    } catch (e) {
      showActionFeedback("error", formatMeetingWorkspaceError(e, "Failed to copy transcript."));
    }
  };

  const handleLoadDiagnostics = async () => {
    try {
      const diag = await getMeetingDiagnostics(meetingId);
      const t = diag?.transcript?.diagnostics || {};
      const summary = [
        `Recording found: ${diag?.recording?.found ? "Yes" : "No"}`,
        `Transcript entries discovered: ${diag?.transcript?.items_count ?? 0}`,
        `Transcript download succeeded: ${diag?.transcript?.download_succeeded ? "Yes" : "No"}`,
        `Transcript lookup status: ${t?.transcript_lookup?.http_status ?? "n/a"}`,
        `Transcript lookup error: ${t?.transcript_lookup?.error || "None"}`,
        `Transcript download status: ${t?.transcript_download?.http_status ?? "n/a"}`,
        `Transcript download error: ${t?.transcript_download?.error || "None"}`,
        `Participants found: ${diag?.participants?.found ? "Yes" : "No"} (${diag?.participants?.count ?? 0})`,
      ].join("\n");
      setDiagnostics(summary);
    } catch (e) {
      setDiagnostics(formatMeetingWorkspaceError(e, "Failed to load troubleshooting details."));
    }
  };

  const handleRegenerateArtifact = async () => {
    if (!meetingId) return;
    setError(null);
    setDiagnostics(null);
    setRegenerating(true);
    setLoading(true);
    try {
      const res = await regenerateArtifact(meetingId);
      const text = (res as { artifact?: string }).artifact || "";
      setArtifact(text);
      const meta = parseArtifactMeta(text);
      setTitle(meta.title);
      setRecordedEt(meta.recordedEt);
    } catch (e) {
      setError(formatMeetingWorkspaceError(e, "Failed to regenerate transcript artifact"));
      setArtifact("");
    } finally {
      setRegenerating(false);
      setLoading(false);
    }
  };

  if (!meetingId) {
    return (
      <div className="p-6">
        <p className="text-text-secondary">No meeting selected.</p>
      </div>
    );
  }

  const breadcrumbTitle = title || (loading ? "Transcript Workspace" : "Meeting Transcript");

  return (
    <div className="space-y-6 max-w-4xl">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-small text-text-secondary">
        <Link href="/meetings" className="text-primary hover:text-primary-hover font-medium">
          Meetings
        </Link>
        <span>/</span>
        <span className="text-text-primary truncate">{breadcrumbTitle}</span>
      </nav>

      <CardSection title="Meeting Details">
        <h2 className="text-section-title text-text-primary">{title || "Meeting Transcript"}</h2>
        <p className="text-body text-text-secondary mt-1">{recordedEt || "—"}</p>
        {loading && (
          <div className="mt-3 flex items-center gap-2 text-text-secondary">
            <span className="inline-block h-4 w-4 rounded-full border-2 border-border border-t-primary animate-spin" />
            Loading meeting details...
          </div>
        )}
      </CardSection>

      <CardSection title="Prompt Template">
        <p className="text-small text-text-secondary mb-2">
          This prompt is preloaded and can be edited and saved locally.
        </p>
        <textarea
          value={promptText}
          onChange={(e) => setPromptText(e.target.value)}
          rows={6}
          className="w-full border border-border rounded-input px-3 py-2 text-body font-mono"
          placeholder="Enter your prompt..."
        />
        <div className="flex gap-2 mt-3">
          <button
            type="button"
            onClick={handleSavePrompt}
            className="px-4 py-2 rounded-input bg-primary text-white font-medium text-body hover:bg-primary-hover"
          >
            Save Prompt
          </button>
          <button
            type="button"
            onClick={handleResetPrompt}
            className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB]"
          >
            Reset to Default
          </button>
          {promptSaved && <span className="text-body text-status-success self-center">Saved</span>}
        </div>
      </CardSection>

      <CardSection title="Transcript Artifact">
        <div className="flex justify-end mb-2">
          <button
            type="button"
            onClick={handleRegenerateArtifact}
            disabled={regenerating}
            className="px-3 py-1.5 rounded-input border border-button-secondaryBorder text-button-secondaryText text-small font-medium hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            {regenerating ? "Regenerating..." : "Regenerate"}
          </button>
        </div>
        {loading ? (
          <div className="flex items-center gap-2 text-text-secondary">
            <span className="inline-block w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin" />
            Loading transcript...
          </div>
        ) : error ? (
          <div className="space-y-3">
            <div className="p-4 bg-status-error/10 border border-status-error/30 rounded-input text-status-error text-body">
              {error}
            </div>
            <div className="text-small text-text-secondary">
              This usually means the recording is available in Webex but the transcript has not been published there yet.
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={loadArtifact}
                className="px-3 py-1.5 rounded-input border border-button-secondaryBorder text-button-secondaryText text-small font-medium hover:bg-[#F9FAFB]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={handleLoadDiagnostics}
                className="px-3 py-1.5 rounded-input border border-button-secondaryBorder text-button-secondaryText text-small font-medium hover:bg-[#F9FAFB]"
              >
                Load troubleshooting details
              </button>
            </div>
            {diagnostics && (
              <div className="rounded-input border border-border bg-app-sidebar px-3 py-2">
                <p className="text-small font-medium text-text-primary">Troubleshooting details</p>
                <pre className="mt-2 whitespace-pre-wrap break-words text-small font-mono text-text-secondary">
                  {diagnostics}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <textarea
            readOnly
            value={artifact}
            rows={16}
            className="w-full border border-border rounded-input px-3 py-2 text-body font-mono bg-app-sidebar resize-y"
          />
        )}
      </CardSection>

      <CardSection title="Actions">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleCopyAndOpenLlmClient}
            disabled={loading || !artifact.trim()}
            className="px-5 py-2.5 rounded-input bg-primary text-white font-medium text-body hover:bg-primary-hover disabled:opacity-50"
          >
            Copy prompt + transcript and open LLM
          </button>
          <button
            type="button"
            onClick={() => setShowMoreActions((prev) => !prev)}
            disabled={loading || !artifact.trim()}
            className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            {showMoreActions ? "Hide More Actions" : "More actions"}
          </button>
        </div>
        {showMoreActions && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadTxt}
              disabled={loading || !artifact.trim()}
              className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              Download (Prompt + Transcript) TXT
            </button>
            <button
              type="button"
              onClick={handleCopyTranscriptOnly}
              disabled={loading || !artifact.trim()}
              className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              Copy Transcript (only)
            </button>
          </div>
        )}
        {actionFeedback && (
          <p
            className={`mt-3 text-small ${
              actionFeedback.type === "success" ? "text-status-success" : "text-status-error"
            }`}
          >
            {actionFeedback.message}
          </p>
        )}
      </CardSection>
    </div>
  );
}
