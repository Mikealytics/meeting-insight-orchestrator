"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { exportTranscriptZip, getMeetings, getSettings, getWebexProfile } from "@/lib/api";
import { CardSection } from "@/components/CardSection";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { WEBEX_PROFILE_REFRESH_EVENT } from "@/lib/constants";
import { toErrorMessage } from "@/lib/error";
import { type Meeting, deriveLastSyncedAt, deriveRecordingPassword, deriveRecordingUrl, formatEtTimestamp } from "@/lib/meetings";

type WebexConnectionState = "loading" | "connected" | "disconnected";

const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseDownloadFilename(contentDisposition: string): string {
  const match = contentDisposition.match(/filename="([^"]+)"/i);
  return match?.[1] || "meeting-transcripts.zip";
}

function formatMeetingsLoadError(error: unknown): string {
  const message = toErrorMessage(error, "Failed to load meetings");
  const normalized = message.toLowerCase();

  if (
    normalized.includes("meeting:recordings_read")
    || normalized.includes("missing required scopes")
    || normalized.includes("recording permissions")
  ) {
    return (
      "Webex denied recording access for this token. Add meeting:recordings_read to your integration scopes, "
      + "save, then sign in again from Settings to refresh your token."
    );
  }
  if (normalized.includes("rate limit")) {
    return "Webex rate-limited recording lookup. Wait a minute and retry.";
  }
  if (normalized.includes("temporarily unavailable") || normalized.includes("unable to reach webex recordings api")) {
    return "Webex recordings service is temporarily unavailable. Retry now or try again shortly.";
  }
  return message;
}

function formatTranscriptExportError(error: unknown): string {
  const message = toErrorMessage(error, "Failed to export transcripts");
  const normalized = message.toLowerCase();

  if (normalized.includes("transcript") && normalized.includes("not available")) {
    return "One or more selected meetings do not have a Webex transcript available yet.";
  }
  if (normalized.includes("rate limit")) {
    return "Webex is rate-limiting transcript export. Wait a minute and retry.";
  }
  if (normalized.includes("temporarily unavailable")) {
    return "Webex is temporarily unavailable. Retry now or try again shortly.";
  }
  return message;
}

function isDisconnectedMeetingsError(message: string): boolean {
  const normalized = message.toLowerCase();
  return normalized.includes("bearer token not configured") || normalized.includes("authentication failed");
}

function isValidDateInput(value: string): boolean {
  return value.trim() === "" || DATE_INPUT_PATTERN.test(value.trim());
}

function MeetingDateCell({ value }: { value?: string | null }) {
  const formatted = formatEtTimestamp(value);
  const [datePart, timePart] = formatted.split(" · ");

  if (!timePart) {
    return <span>{formatted}</span>;
  }

  return (
    <div className="leading-5">
      <div>{datePart}</div>
      <div className="text-[12px] text-text-muted">{timePart}</div>
    </div>
  );
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingAllZip, setDownloadingAllZip] = useState(false);
  const [downloadingSelectedZip, setDownloadingSelectedZip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<number>(30);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [draftFromDate, setDraftFromDate] = useState("");
  const [draftToDate, setDraftToDate] = useState("");
  const [draftQuery, setDraftQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [query, setQuery] = useState("");
  const [webexConnectionState, setWebexConnectionState] = useState<WebexConnectionState>("loading");
  const [webexConnectionMessage, setWebexConnectionMessage] = useState<string | null>(null);
  const [copiedMeetingId, setCopiedMeetingId] = useState<string | null>(null);
  const [selectedMeetingIds, setSelectedMeetingIds] = useState<Set<string>>(new Set());

  const loadWebexConnectionState = useCallback(async () => {
    setWebexConnectionState("loading");
    setWebexConnectionMessage("Checking your Webex connection...");
    try {
      const settings = await getSettings();
      if (!settings?.webex_token_present) {
        setWebexConnectionState("disconnected");
        setWebexConnectionMessage("Connect Webex in Settings, then test your connection.");
        setMeetings([]);
        return;
      }
      await getWebexProfile();
      setWebexConnectionState("connected");
      setWebexConnectionMessage(null);
    } catch {
      setWebexConnectionState("disconnected");
      setWebexConnectionMessage("Your saved Webex connection needs attention. Reconnect in Settings and test connection.");
      setMeetings([]);
    }
  }, []);

  const load = useCallback(async () => {
    if (webexConnectionState !== "connected") {
      setLoading(false);
      setMeetings([]);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const params: { days?: number; from?: string; to?: string; q?: string } = { days };
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      if (query.trim()) params.q = query.trim();
      const res = await getMeetings(params);
      setMeetings(res.meetings || []);
    } catch (e) {
      const formattedError = formatMeetingsLoadError(e);
      if (isDisconnectedMeetingsError(formattedError)) {
        setWebexConnectionState("disconnected");
        setWebexConnectionMessage("Your Webex connection needs attention. Reconnect in Settings and test connection.");
        setError(null);
        setMeetings([]);
      } else {
        setError(formattedError);
        setMeetings([]);
      }
    } finally {
      setLoading(false);
    }
  }, [days, fromDate, query, toDate, webexConnectionState]);

  useEffect(() => {
    void loadWebexConnectionState();
  }, [loadWebexConnectionState]);

  useEffect(() => {
    const handleProfileRefresh = () => {
      void loadWebexConnectionState();
    };
    window.addEventListener(WEBEX_PROFILE_REFRESH_EVENT, handleProfileRefresh);
    return () => {
      window.removeEventListener(WEBEX_PROFILE_REFRESH_EVENT, handleProfileRefresh);
    };
  }, [loadWebexConnectionState]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const visibleIds = new Set(meetings.map((meeting) => meeting.meeting_id));
    setSelectedMeetingIds((prev) => {
      const next = new Set(Array.from(prev).filter((id) => visibleIds.has(id)));
      if (next.size === prev.size) return prev;
      return next;
    });
  }, [meetings]);

  const visibleMeetingIds = useMemo(() => meetings.map((meeting) => meeting.meeting_id), [meetings]);
  const allVisibleSelected = meetings.length > 0 && meetings.every((meeting) => selectedMeetingIds.has(meeting.meeting_id));
  const selectedCount = selectedMeetingIds.size;
  const canLoadMeetings = webexConnectionState === "connected";
  const hasAppliedAdvancedFilters = Boolean(fromDate || toDate || query.trim());
  const appliedAdvancedFilterSummary = useMemo(() => {
    const summary: string[] = [];
    if (fromDate) summary.push(`From ${fromDate}`);
    if (toDate) summary.push(`To ${toDate}`);
    if (query.trim()) summary.push(`Search "${query.trim()}"`);
    return summary.join(" • ");
  }, [fromDate, query, toDate]);

  const updateCachedStatus = (meetingIdsToMark: Set<string>) => {
    const nowIso = new Date().toISOString();
    setMeetings((prev) =>
      prev.map((meeting) =>
        meetingIdsToMark.has(meeting.meeting_id)
          ? {
              ...meeting,
              transcript_cache_status: "cached",
              transcript_last_synced_at: nowIso,
              last_synced_at_utc: nowIso,
            }
          : meeting,
      ),
    );
  };

  const downloadTranscripts = async (meetingIds: string[], mode: "all" | "selected") => {
    if (meetingIds.length === 0) return;
    if (mode === "all") setDownloadingAllZip(true);
    if (mode === "selected") setDownloadingSelectedZip(true);
    try {
      const { blob, filename } = await exportTranscriptZip(meetingIds);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = parseDownloadFilename(filename);
      a.click();
      URL.revokeObjectURL(url);
      updateCachedStatus(new Set(meetingIds));
    } catch (e) {
      setError(formatTranscriptExportError(e));
    } finally {
      if (mode === "all") setDownloadingAllZip(false);
      if (mode === "selected") setDownloadingSelectedZip(false);
    }
  };

  const handleDownloadAllTranscripts = async () => {
    await downloadTranscripts(visibleMeetingIds, "all");
  };

  const handleDownloadSelectedTranscripts = async () => {
    await downloadTranscripts(Array.from(selectedMeetingIds), "selected");
  };

  const handleSelectAllVisible = () => {
    setSelectedMeetingIds((prev) => {
      if (allVisibleSelected) return new Set(Array.from(prev).filter((id) => !visibleMeetingIds.includes(id)));
      const next = new Set(prev);
      visibleMeetingIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const toggleMeetingSelection = (meetingId: string) => {
    setSelectedMeetingIds((prev) => {
      const next = new Set(prev);
      if (next.has(meetingId)) next.delete(meetingId);
      else next.add(meetingId);
      return next;
    });
  };

  const handleApplyAdvancedFilters = () => {
    setError(null);
    const nextFrom = draftFromDate.trim();
    const nextTo = draftToDate.trim();
    const nextQuery = draftQuery.trim();

    if (!isValidDateInput(nextFrom) || !isValidDateInput(nextTo)) {
      setError("From and To must be valid dates in YYYY-MM-DD format.");
      return;
    }
    if (nextFrom && nextTo && nextFrom > nextTo) {
      setError("From date must be before or equal to To date.");
      return;
    }

    setFromDate(nextFrom);
    setToDate(nextTo);
    setQuery(nextQuery);
  };

  const handleClearAdvancedFilters = () => {
    setError(null);
    setDraftFromDate("");
    setDraftToDate("");
    setDraftQuery("");
    setFromDate("");
    setToDate("");
    setQuery("");
  };

  return (
    <div className="space-y-6 max-w-[1200px]">
      <div>
        <h1 className="text-app-title text-text-primary">Meetings</h1>
        <p className="text-small text-text-secondary mt-1">
          Retrieve and prepare Webex meeting transcripts for AI-assisted analysis.
        </p>
      </div>

      {webexConnectionState === "disconnected" && (
        <CardSection className="border-[#F59E0B]/40 bg-[#FFFBEB]">
          <h2 className="text-section-title text-text-primary">Get Started in 4 Steps</h2>
          <p className="mt-1 text-body text-text-secondary">
            {webexConnectionMessage || "Connect Webex to start loading meetings and preparing summaries."}
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="rounded-input border border-border bg-app-surface px-3 py-2 text-body text-text-primary">1. Connect Webex</div>
            <div className="rounded-input border border-border bg-app-surface px-3 py-2 text-body text-text-primary">2. Test connection</div>
            <div className="rounded-input border border-border bg-app-surface px-3 py-2 text-body text-text-primary">3. Open first meeting</div>
            <div className="rounded-input border border-border bg-app-surface px-3 py-2 text-body text-text-primary">4. Open in LLM</div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/settings"
              className="px-4 py-2 rounded-input bg-primary text-white font-medium text-body hover:bg-primary-hover"
            >
              Connect Webex
            </Link>
            <button
              type="button"
              onClick={() => void loadWebexConnectionState()}
              className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB]"
            >
              Refresh connection
            </button>
          </div>
        </CardSection>
      )}

      <CardSection>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-2">
              {([30, 60, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`px-4 py-2 rounded-input text-body font-medium ${
                    days === d
                      ? "bg-primary text-white hover:bg-primary-hover"
                      : "bg-app-surface border border-button-secondaryBorder text-button-secondaryText hover:bg-[#F9FAFB]"
                  }`}
                >
                  {d} days
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAdvancedFiltersOpen((prev) => !prev)}
              className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB]"
            >
              {advancedFiltersOpen ? "Hide Advanced Filters" : "Advanced Filters"}
            </button>
            <span className="text-small text-text-secondary">Quick ranges include today (ET).</span>
          </div>

          {!advancedFiltersOpen && hasAppliedAdvancedFilters && (
            <p className="text-small text-text-secondary">Advanced filters applied: {appliedAdvancedFilterSummary}</p>
          )}

          {advancedFiltersOpen && (
            <form
              className="rounded-input border border-border bg-app-sidebar p-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                handleApplyAdvancedFilters();
              }}
            >
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-small text-text-secondary">From</label>
                  <input
                    type="date"
                    value={draftFromDate}
                    onChange={(e) => setDraftFromDate(e.target.value)}
                    className="border border-border rounded-input px-3 py-2 text-body bg-white"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-small text-text-secondary">To</label>
                  <input
                    type="date"
                    value={draftToDate}
                    onChange={(e) => setDraftToDate(e.target.value)}
                    className="border border-border rounded-input px-3 py-2 text-body bg-white"
                  />
                </div>
              </div>
              <input
                type="text"
                placeholder="Search by meeting topic"
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
                className="w-full border border-border rounded-input px-3 py-2 text-body bg-white placeholder:text-text-muted"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={!canLoadMeetings}
                  className="px-4 py-2 rounded-input bg-primary text-white font-medium text-body hover:bg-primary-hover disabled:opacity-50"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={handleClearAdvancedFilters}
                  className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB]"
                >
                  Clear advanced filters
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadAllTranscripts}
              disabled={!canLoadMeetings || loading || downloadingAllZip || downloadingSelectedZip || meetings.length === 0}
              className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              {downloadingAllZip ? "Exporting..." : "Export all transcripts"}
            </button>
            <button
              type="button"
              onClick={handleDownloadSelectedTranscripts}
              disabled={!canLoadMeetings || loading || downloadingAllZip || downloadingSelectedZip || selectedCount === 0}
              className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              {downloadingSelectedZip ? "Exporting..." : `Export selected transcripts (${selectedCount})`}
            </button>
          </div>
        </div>
      </CardSection>

      {error && (
        <div className="flex items-center justify-between gap-4 p-4 bg-status-error/10 border border-status-error/30 rounded-card text-status-error text-body">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 rounded-input bg-status-error/20 hover:bg-status-error/30 font-medium text-small"
          >
            Retry
          </button>
        </div>
      )}

      <CardSection className="p-0 overflow-hidden">
        {webexConnectionState === "loading" ? (
          <div className="space-y-1">
            <div className="px-5 pt-4 flex items-center gap-2 text-text-secondary">
              <span className="inline-block h-4 w-4 rounded-full border-2 border-border border-t-primary animate-spin" />
              Loading meetings...
            </div>
            <LoadingSkeleton rows={6} />
          </div>
        ) : webexConnectionState === "disconnected" ? (
          <EmptyState message="Connect Webex in Settings, then test connection to load your meetings." />
        ) : loading ? (
          <div className="space-y-1">
            <div className="px-5 pt-4 flex items-center gap-2 text-text-secondary">
              <span className="inline-block h-4 w-4 rounded-full border-2 border-border border-t-primary animate-spin" />
              Loading meetings...
            </div>
            <LoadingSkeleton rows={8} />
          </div>
        ) : error ? (
          <EmptyState message="Unable to load meetings. Resolve the error above and retry." />
        ) : meetings.length === 0 ? (
          <EmptyState message="No meetings found for the selected filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-body">
              <thead>
                <tr className="bg-[#F3F4F6]">
                  <th className="w-[52px] text-left py-2.5 px-4 text-table-header text-text-primary">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={handleSelectAllVisible}
                      aria-label={allVisibleSelected ? "Clear all visible meetings" : "Select all visible meetings"}
                      className="h-4 w-4"
                    />
                  </th>
                  <th className="w-[31%] text-left py-2.5 px-4 text-table-header text-text-primary">Topic</th>
                  <th className="w-[18%] text-left py-2.5 px-4 text-table-header text-text-primary">Date (ET)</th>
                  <th className="w-[13%] text-left py-2.5 px-4 text-table-header text-text-primary">Recording</th>
                  <th className="w-[11%] py-2.5 px-4 text-center text-table-header text-text-primary">Password</th>
                  <th className="w-[10%] py-2.5 px-4 text-center text-table-header text-text-primary">
                    <span className="block">Transcript</span>
                    <span className="block">Status</span>
                  </th>
                  <th className="w-[17%] text-left py-2.5 px-4 text-table-header text-text-primary">Actions</th>
                </tr>
              </thead>
              <tbody>
                {meetings.map((m) => (
                  <tr
                    key={m.meeting_id}
                    className="border-t border-border hover:bg-[#F9FAFB] transition-colors"
                  >
                    <td className="py-2.5 px-4 align-middle">
                      <input
                        type="checkbox"
                        checked={selectedMeetingIds.has(m.meeting_id)}
                        onChange={() => toggleMeetingSelection(m.meeting_id)}
                        aria-label={`Select meeting ${m.topic || m.meeting_id}`}
                        className="h-4 w-4"
                      />
                    </td>
                    <td className="py-2.5 px-4 align-middle">
                      <div
                        className="leading-5 text-text-primary"
                        title={m.topic || "—"}
                        style={{
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {m.topic || "—"}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 align-middle text-text-secondary">
                      <MeetingDateCell value={m.recorded_start_utc || m.recorded_start_et} />
                    </td>
                    <td className="py-2.5 px-4 align-middle">
                      {deriveRecordingUrl(m) ? (
                        <a
                          href={deriveRecordingUrl(m) || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-w-0 items-center rounded-input border border-button-secondaryBorder px-3 py-1.5 text-small font-medium text-primary hover:bg-[#F9FAFB] hover:text-primary-hover"
                        >
                          Open
                        </a>
                      ) : (
                        <span className="text-text-muted">Not available</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 align-middle">
                      {deriveRecordingPassword(m) ? (
                        <div className="flex items-center justify-center gap-2">
                          <span className="max-w-[72px] truncate font-mono text-[13px] text-text-secondary" title={deriveRecordingPassword(m) || ""}>
                            {deriveRecordingPassword(m)}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(deriveRecordingPassword(m) || "");
                                setCopiedMeetingId(m.meeting_id);
                                setTimeout(() => setCopiedMeetingId((prev) => (prev === m.meeting_id ? null : prev)), 1200);
                              } catch {
                                // Ignore clipboard failures in restricted browser contexts.
                              }
                            }}
                            className="shrink-0 rounded-input border border-button-secondaryBorder px-2.5 py-1 text-small text-button-secondaryText hover:bg-[#F9FAFB]"
                          >
                            {copiedMeetingId === m.meeting_id ? "Copied" : "Copy"}
                          </button>
                        </div>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 align-middle">
                      <div className="flex flex-col items-center gap-1 text-center">
                        <StatusBadge status={m.transcript_cache_status} />
                        {m.transcript_cache_status === "cached" && deriveLastSyncedAt(m) && (
                          <span className="text-[12px] text-text-muted">
                            Last synced: {formatEtTimestamp(deriveLastSyncedAt(m))}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 align-middle whitespace-nowrap">
                      <Link
                        href={`/meeting/${encodeURIComponent(m.meeting_id)}`}
                        className="inline-flex flex-col items-center rounded-input border border-button-secondaryBorder px-3 py-1.5 text-center text-small font-medium leading-4 text-primary hover:bg-[#F9FAFB] hover:text-primary-hover"
                      >
                        <span>Review + Send</span>
                        <span>to LLM</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardSection>
    </div>
  );
}
