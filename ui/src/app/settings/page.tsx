"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  getWebexOAuthStartUrl,
  getWebexOAuthConfig,
  getSettings,
  getWebexProfile,
  postSettings,
  clearWebexCredentials,
  testWebex,
  clearTranscriptCache,
  resetAllData,
} from "@/lib/api";
import { CardSection } from "@/components/CardSection";
import { DEFAULT_LLM_CLIENT_OPTIONS, DEFAULT_LLM_CLIENT_URL, WEBEX_PROFILE_REFRESH_EVENT } from "@/lib/constants";
import { toErrorMessage } from "@/lib/error";

type Settings = {
  llm_client_url: string;
  llm_client_custom_urls: string[];
  webex_token_present: boolean;
  webex_oauth_client_id_present: boolean;
  webex_oauth_client_secret_present: boolean;
};

type OAuthConfigState = "loading" | "ready" | "misconfigured" | "error";
type WebexConnectionState = "loading" | "connected" | "needs_auth" | "not_connected";
type WebexProfile = {
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  emails?: string[] | null;
};

const REQUIRED_WEBEX_SCOPES =
  "spark:kms, spark:people_read, meeting:schedules_read, meeting:participants_read, meeting:transcripts_read, meeting:recordings_read";

function getWebexProfileName(profile: WebexProfile): string {
  const displayName = (profile.displayName || "").trim();
  if (displayName) return displayName;

  const firstName = (profile.firstName || "").trim();
  const lastName = (profile.lastName || "").trim();
  const fullName = `${firstName} ${lastName}`.trim();
  if (fullName) return fullName;

  const email = (profile.emails || []).find((value) => (value || "").trim()) || "";
  if (email.trim()) return email.trim();
  return "Webex User";
}

function withOauthScopeGuidance(reason: string, oauthError: string): string {
  const normalized = `${oauthError} ${reason}`.toLowerCase();
  if (!normalized.includes("invalid_scope")) return reason;
  if (normalized.includes("meeting:recordings_read")) return reason;
  return `${reason} Required permissions: ${REQUIRED_WEBEX_SCOPES}.`;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function getLlmCustomLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname !== "/" ? parsed.pathname : ""}`;
  } catch {
    return url;
  }
}

function SetupCard({
  title,
  description,
  badge,
  children,
}: {
  title: string;
  description: string;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-card border border-border bg-white p-5 shadow-card">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-section-title text-text-primary">{title}</h3>
          {badge && (
            <span className="inline-flex items-center rounded-full bg-nav-activeBg px-2.5 py-1 text-small font-medium text-nav-activeText">
              {badge}
            </span>
          )}
        </div>
        <p className="max-w-2xl text-body text-text-secondary">{description}</p>
      </div>
      <div className="mt-4 space-y-4">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const handledOAuthResultRef = useRef<string | null>(null);
  const llmSavedTimerRef = useRef<number | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [webexToken, setWebexToken] = useState("");
  const [llmClientUrl, setLlmClientUrl] = useState(DEFAULT_LLM_CLIENT_URL);
  const [llmClientCustomUrls, setLlmClientCustomUrls] = useState<string[]>([]);
  const [newLlmClientUrl, setNewLlmClientUrl] = useState("");
  const [webexTest, setWebexTest] = useState<{ success: boolean; status_code: number; message?: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingWebexToken, setSavingWebexToken] = useState(false);
  const [savingWebexOAuthCredentials, setSavingWebexOAuthCredentials] = useState(false);
  const [startingWebexLogin, setStartingWebexLogin] = useState(false);
  const [savingLlmClient, setSavingLlmClient] = useState(false);
  const [llmSaved, setLlmSaved] = useState(false);
  const [clearingWebex, setClearingWebex] = useState(false);
  const [resettingAllData, setResettingAllData] = useState(false);
  const [showResetAllDataConfirm, setShowResetAllDataConfirm] = useState(false);
  const [webexClientId, setWebexClientId] = useState("");
  const [webexClientSecret, setWebexClientSecret] = useState("");
  const [oauthConfigState, setOauthConfigState] = useState<OAuthConfigState>("loading");
  const [oauthMissingVars, setOauthMissingVars] = useState<string[]>([]);
  const [webexConnectionState, setWebexConnectionState] = useState<WebexConnectionState>("loading");
  const [connectedWebexUser, setConnectedWebexUser] = useState<string | null>(null);
  const [webexConnectionMessage, setWebexConnectionMessage] = useState<string | null>(null);

  const refreshWebexConnection = useCallback(async (nextSettings: Settings | null) => {
    if (!nextSettings?.webex_token_present) {
      setWebexConnectionState("not_connected");
      setConnectedWebexUser(null);
      setWebexConnectionMessage(null);
      return;
    }

    setWebexConnectionState("loading");
    setConnectedWebexUser(null);
    setWebexConnectionMessage("Checking your saved Webex connection...");

    try {
      const profile = await getWebexProfile();
      setWebexConnectionState("connected");
      setConnectedWebexUser(getWebexProfileName(profile));
      setWebexConnectionMessage("Webex is connected on this computer.");
    } catch (e) {
      setWebexConnectionState("needs_auth");
      setConnectedWebexUser(null);
      setWebexConnectionMessage(toErrorMessage(e, "Your saved Webex connection needs attention."));
    }
  }, []);

  const loadSettings = useCallback(async (): Promise<Settings | null> => {
    try {
      const s = await getSettings();
      setSettings(s);
      setLlmClientUrl(s.llm_client_url || DEFAULT_LLM_CLIENT_URL);
      setLlmClientCustomUrls(s.llm_client_custom_urls || []);
      await refreshWebexConnection(s);
      return s;
    } catch {
      setSettings(null);
      setWebexConnectionState("not_connected");
      setConnectedWebexUser(null);
      setWebexConnectionMessage(null);
      setLlmClientUrl(DEFAULT_LLM_CLIENT_URL);
      setLlmClientCustomUrls([]);
      return null;
    }
  }, [refreshWebexConnection]);

  const refreshOauthConfig = useCallback(async () => {
    setOauthConfigState("loading");
    try {
      const config = await getWebexOAuthConfig();
      setOauthConfigState(config.configured ? "ready" : "misconfigured");
      setOauthMissingVars(config.missing || []);
    } catch {
      setOauthConfigState("error");
      setOauthMissingVars(["WEBEX_CLIENT_ID", "WEBEX_CLIENT_SECRET"]);
    }
  }, []);

  const saveManualWebexToken = async (): Promise<boolean> => {
    setSavingWebexToken(true);
    setErrorMessage(null);
    try {
      await postSettings({
        webex_bearer_token: webexToken || undefined,
      });
      await loadSettings();
      window.dispatchEvent(new CustomEvent(WEBEX_PROFILE_REFRESH_EVENT));
      return true;
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to save your temporary Webex key."));
      return false;
    } finally {
      setSavingWebexToken(false);
    }
  };

  useEffect(() => {
    void loadSettings();
    void refreshOauthConfig();
  }, [loadSettings, refreshOauthConfig]);

  useEffect(
    () => () => {
      if (llmSavedTimerRef.current !== null) {
        window.clearTimeout(llmSavedTimerRef.current);
      }
    },
    [],
  );

  const handleSaveWebexToken = async () => {
    await saveManualWebexToken();
  };

  const handleBeginWebexLogin = () => {
    setErrorMessage(null);
    if (oauthConfigState === "loading") {
      setErrorMessage("Still checking whether Webex sign-in is ready on this computer. Please try again in a moment.");
      return;
    }
    if (oauthConfigState === "misconfigured") {
      const missingAppSetup =
        oauthMissingVars.includes("WEBEX_CLIENT_ID") || oauthMissingVars.includes("WEBEX_CLIENT_SECRET");
      setErrorMessage(
        missingAppSetup
          ? "Webex sign-in needs a saved Webex App ID (Client ID) and Webex App Secret (Client Secret) first. Add them in Stay signed in with Webex below."
          : "Webex sign-in is not ready yet. Finish the setup below, then try again.",
      );
      return;
    }
    if (oauthConfigState === "error") {
      setErrorMessage("We could not check your Webex sign-in setup. Make sure the backend is running and try again.");
      return;
    }
    setStartingWebexLogin(true);
    window.location.assign(getWebexOAuthStartUrl());
  };

  const handleSaveWebexOAuthCredentials = async () => {
    setErrorMessage(null);
    const payload: { webex_client_id?: string; webex_client_secret?: string } = {};
    const normalizedClientId = webexClientId.trim();
    const normalizedClientSecret = webexClientSecret.trim();
    if (normalizedClientId) payload.webex_client_id = normalizedClientId;
    if (normalizedClientSecret) payload.webex_client_secret = normalizedClientSecret;

    if (!payload.webex_client_id && !payload.webex_client_secret) {
      setErrorMessage("Enter your Webex App ID (Client ID) and/or Webex App Secret (Client Secret) to save.");
      return;
    }

    setSavingWebexOAuthCredentials(true);
    try {
      await postSettings(payload);
      setWebexClientId("");
      setWebexClientSecret("");
      await loadSettings();
      await refreshOauthConfig();
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to save your Webex sign-in setup."));
    } finally {
      setSavingWebexOAuthCredentials(false);
    }
  };

  const clearLlmSavedState = () => {
    if (llmSavedTimerRef.current !== null) {
      window.clearTimeout(llmSavedTimerRef.current);
      llmSavedTimerRef.current = null;
    }
    setLlmSaved(false);
  };

  const showLlmSavedState = () => {
    if (llmSavedTimerRef.current !== null) {
      window.clearTimeout(llmSavedTimerRef.current);
    }
    setLlmSaved(true);
    llmSavedTimerRef.current = window.setTimeout(() => {
      setLlmSaved(false);
      llmSavedTimerRef.current = null;
    }, 2000);
  };

  const persistLlmClientSettings = async ({
    nextLlmClientUrl,
    nextLlmClientCustomUrls,
    clearCustomInput = false,
  }: {
    nextLlmClientUrl: string;
    nextLlmClientCustomUrls: string[];
    clearCustomInput?: boolean;
  }): Promise<boolean> => {
    setSavingLlmClient(true);
    setErrorMessage(null);
    clearLlmSavedState();
    const normalizedLlmClientUrl = nextLlmClientUrl.trim();
    if (!normalizedLlmClientUrl || !isValidHttpUrl(normalizedLlmClientUrl)) {
      setSavingLlmClient(false);
      setErrorMessage("LLM client URL must be a valid http(s) URL.");
      return false;
    }
    const normalizedCustomUrls: string[] = [];
    const seenCustomUrls = new Set<string>();
    for (const value of nextLlmClientCustomUrls) {
      const normalized = value.trim();
      if (!normalized) continue;
      if (!isValidHttpUrl(normalized)) {
        setSavingLlmClient(false);
        setErrorMessage("Each custom LLM URL must be a valid http(s) URL.");
        return false;
      }
      const key = normalized.toLowerCase();
      if (seenCustomUrls.has(key)) continue;
      seenCustomUrls.add(key);
      normalizedCustomUrls.push(normalized);
    }
    try {
      await postSettings({
        llm_client_url: normalizedLlmClientUrl,
        llm_client_custom_urls: normalizedCustomUrls,
      });
      await loadSettings();
      if (clearCustomInput) {
        setNewLlmClientUrl("");
      }
      showLlmSavedState();
      return true;
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to save LLM client URL."));
      return false;
    } finally {
      setSavingLlmClient(false);
    }
  };

  const handleSaveLlmClient = async () => {
    await persistLlmClientSettings({
      nextLlmClientUrl: llmClientUrl,
      nextLlmClientCustomUrls: llmClientCustomUrls,
    });
  };

  const handleAddLlmClientUrl = () => {
    setErrorMessage(null);
    clearLlmSavedState();
    const normalized = newLlmClientUrl.trim();
    if (!normalized) {
      setErrorMessage("Enter a custom LLM URL to add.");
      return;
    }
    if (!isValidHttpUrl(normalized)) {
      setErrorMessage("Custom LLM URL must be a valid http(s) URL.");
      return;
    }
    const key = normalized.toLowerCase();
    const existingDefault = DEFAULT_LLM_CLIENT_OPTIONS.find((option) => option.url.toLowerCase() === key);
    if (existingDefault) {
      setLlmClientUrl(existingDefault.url);
      setNewLlmClientUrl("");
      return;
    }
    const existingCustom = llmClientCustomUrls.find((url) => url.toLowerCase() === key);
    if (existingCustom) {
      setLlmClientUrl(existingCustom);
      setNewLlmClientUrl("");
      return;
    }
    setLlmClientCustomUrls((prev) => [...prev, normalized]);
    setLlmClientUrl(normalized);
    setNewLlmClientUrl("");
  };

  const handleResetLlmClientDefaults = async () => {
    await persistLlmClientSettings({
      nextLlmClientUrl: DEFAULT_LLM_CLIENT_URL,
      nextLlmClientCustomUrls: [],
      clearCustomInput: true,
    });
  };

  const handleClearWebexCredentials = async () => {
    if (
      !confirm(
        "Clear all saved Webex setup from this computer? This removes your temporary key, saved Webex sign-in setup, and current Webex session.",
      )
    ) {
      return;
    }
    setClearingWebex(true);
    setErrorMessage(null);
    try {
      await clearWebexCredentials();
      setWebexToken("");
      setWebexClientId("");
      setWebexClientSecret("");
      setWebexTest(null);
      await loadSettings();
      await refreshOauthConfig();
      window.dispatchEvent(new CustomEvent(WEBEX_PROFILE_REFRESH_EVENT));
    } finally {
      setClearingWebex(false);
    }
  };

  const handleTestWebex = async () => {
    setErrorMessage(null);
    setWebexTest(null);
    if (webexToken) {
      const saved = await saveManualWebexToken();
      if (!saved) {
        setWebexTest({ success: false, status_code: 0, message: "We could not save your temporary Webex key for testing." });
        return;
      }
    }
    try {
      if (!webexToken && !settings?.webex_token_present) {
        setWebexTest({ success: false, status_code: 0, message: "Add a temporary Webex key or sign in with Webex first." });
        return;
      }
      const res = await testWebex();
      setWebexTest({
        success: res.success,
        status_code: res.status_code ?? 0,
        message: res.message,
      });
      if (res.success) {
        await loadSettings();
        window.dispatchEvent(new CustomEvent(WEBEX_PROFILE_REFRESH_EVENT));
      }
    } catch (e) {
      setWebexTest({
        success: false,
        status_code: 0,
        message: toErrorMessage(e, "Request failed"),
      });
    } finally {
      setStartingWebexLogin(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const oauth = params.get("oauth");
    const reason = params.get("reason");
    const oauthError = params.get("oauth_error") || "";
    if (!oauth) return;

    const key = `${oauth}:${reason || ""}`;
    if (handledOAuthResultRef.current === key) return;
    handledOAuthResultRef.current = key;
    setStartingWebexLogin(false);

    if (oauth === "success") {
      setErrorMessage(null);
      setWebexTest({ success: true, status_code: 200, message: "Webex sign-in finished successfully." });
      void loadSettings();
      window.dispatchEvent(new CustomEvent(WEBEX_PROFILE_REFRESH_EVENT));
    } else if (oauth === "error") {
      const oauthReason = withOauthScopeGuidance(reason || "Webex sign-in did not finish. Please try again.", oauthError);
      setErrorMessage(oauthReason);
      setWebexTest({ success: false, status_code: 0, message: oauthReason });
    }

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("oauth");
    cleanUrl.searchParams.delete("reason");
    cleanUrl.searchParams.delete("oauth_error");
    cleanUrl.searchParams.delete("status_code");
    window.history.replaceState({}, "", cleanUrl.toString());
  }, [loadSettings]);

  const handleClearLocalData = async () => {
    if (!confirm("Clear all local transcript and meeting data from this machine?")) return;
    setErrorMessage(null);
    try {
      await clearTranscriptCache();
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to clear local data."));
    }
  };

  const handleRequestResetAllData = () => {
    if (resettingAllData) return;
    setShowResetAllDataConfirm(true);
  };

  const handleCancelResetAllData = () => {
    if (resettingAllData) return;
    setShowResetAllDataConfirm(false);
  };

  const handleConfirmResetAllData = async () => {
    setResettingAllData(true);
    setErrorMessage(null);
    try {
      await resetAllData();
      setWebexToken("");
      setWebexClientId("");
      setWebexClientSecret("");
      setWebexTest(null);
      setLlmClientUrl(DEFAULT_LLM_CLIENT_URL);
      setLlmClientCustomUrls([]);
      setNewLlmClientUrl("");
      await loadSettings();
      await refreshOauthConfig();
      setShowResetAllDataConfirm(false);
      window.dispatchEvent(new CustomEvent(WEBEX_PROFILE_REFRESH_EVENT));
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to delete local user data."));
    } finally {
      setResettingAllData(false);
    }
  };

  const loginButtonDisabled = startingWebexLogin || oauthConfigState !== "ready";
  const temporaryKeySaved = Boolean(settings?.webex_token_present);
  const appIdSaved = Boolean(settings?.webex_oauth_client_id_present);
  const appSecretSaved = Boolean(settings?.webex_oauth_client_secret_present);
  const baseLlmClientOptions = [
    ...DEFAULT_LLM_CLIENT_OPTIONS.map((option) => ({ label: option.label, url: option.url })),
    ...llmClientCustomUrls.map((url) => ({ label: `Custom: ${getLlmCustomLabel(url)}`, url })),
  ];
  const llmClientOptions = [...baseLlmClientOptions];
  const normalizedSelectedLlmClientUrl = llmClientUrl.trim();
  const selectedLlmClientInOptions = llmClientOptions.some((option) => option.url === normalizedSelectedLlmClientUrl);
  if (!selectedLlmClientInOptions && normalizedSelectedLlmClientUrl && isValidHttpUrl(normalizedSelectedLlmClientUrl)) {
    llmClientOptions.push({
      label: `Custom: ${getLlmCustomLabel(normalizedSelectedLlmClientUrl)}`,
      url: normalizedSelectedLlmClientUrl,
    });
  }
  const llmClientSelectValue = normalizedSelectedLlmClientUrl || DEFAULT_LLM_CLIENT_URL;
  const webexStatusDotClass =
    webexConnectionState === "connected"
      ? "bg-status-success"
      : webexConnectionState === "loading" && settings?.webex_token_present
        ? "bg-text-muted"
        : "bg-status-error";
  const webexStatusDotTitle =
    webexConnectionState === "connected"
      ? "Connected"
      : webexConnectionState === "loading" && settings?.webex_token_present
        ? "Checking connection"
        : "Not connected";

  const webexStatusTitle =
    webexConnectionState === "connected"
      ? connectedWebexUser
        ? `Signed in as ${connectedWebexUser}`
        : "Signed in to Webex"
      : webexConnectionState === "needs_auth"
        ? "Your saved Webex connection needs attention"
        : webexConnectionState === "loading" && settings?.webex_token_present
          ? "Checking your saved Webex connection"
          : "Not connected to Webex yet";

  const webexStatusBody =
    webexConnectionState === "connected"
      ? "You can open Meetings and work with your available Webex recordings and transcripts."
      : webexConnectionState === "needs_auth"
        ? "Your saved Webex connection expired or needs to be refreshed."
        : "Choose the faster option for today, or set up Webex sign-in to stay connected on this computer.";

  const signInSetupMessage =
    oauthConfigState === "ready"
      ? "Webex sign-in is ready on this computer."
      : oauthConfigState === "loading"
        ? "Checking whether Webex sign-in is ready on this computer..."
        : oauthConfigState === "misconfigured"
          ? "Save your Webex App ID (Client ID) and Webex App Secret (Client Secret) first, then click Login with Webex."
          : "We could not check your Webex sign-in setup right now. Make sure the backend is running.";

  const signInSetupMessageClass =
    oauthConfigState === "ready"
      ? "text-status-success"
      : oauthConfigState === "misconfigured" || oauthConfigState === "error"
        ? "text-status-error"
        : "text-text-secondary";

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-app-title text-text-primary">Settings</h1>
      {errorMessage && (
        <div className="rounded-input border border-status-error/30 bg-status-error/10 p-3 text-body text-status-error">
          {errorMessage}
        </div>
      )}

      <CardSection title="Webex">
        <p className="mb-4 text-small text-text-secondary">
          Choose the easiest way to connect your Webex account on this computer.
        </p>
        <div className="space-y-4">
          <div className="rounded-card border border-border bg-app-sidebar p-4 shadow-card">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-table-header text-text-muted">Webex account</p>
                  <span className={`h-2.5 w-2.5 rounded-full ${webexStatusDotClass}`} title={webexStatusDotTitle} />
                </div>
                <h3 className="text-section-title text-text-primary">{webexStatusTitle}</h3>
                <p className="text-body text-text-secondary">{webexStatusBody}</p>
                {webexConnectionState === "loading" && settings?.webex_token_present && (
                  <p className="text-small text-text-secondary">Checking your saved Webex connection...</p>
                )}
                {webexConnectionState === "needs_auth" && webexConnectionMessage && (
                  <p className="text-small text-status-error">{webexConnectionMessage}</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleTestWebex}
                className="shrink-0 rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB]"
              >
                Check connection
              </button>
            </div>
          </div>

          {webexTest && (
            <div
              className={`rounded-card border p-3 ${webexTest.success ? "border-status-success/30 bg-status-success/10 text-status-success" : "border-status-error/30 bg-status-error/10 text-status-error"}`}
            >
              <p className="text-body font-medium">
                {webexTest.success ? "Connection looks good." : "We could not connect to Webex."}
              </p>
              {webexTest.message && <p className="mt-1 text-small">{webexTest.message}</p>}
              {webexTest.status_code > 0 && <p className="mt-1 text-small">HTTP {webexTest.status_code}</p>}
            </div>
          )}

          <SetupCard
            title="Quick start for today"
            badge="Recommended"
            description="Use a temporary 12-hour Webex key. It is the fastest way to get started today, but it expires after about 12 hours."
          >
            <div className="space-y-2">
              <label className="block text-table-header text-text-primary">Temporary 12-hour Webex key</label>
              <input
                type="password"
                value={webexToken}
                onChange={(e) => setWebexToken(e.target.value)}
                className="w-full rounded-input border border-border px-3 py-2 text-body"
                placeholder={temporaryKeySaved ? "Saved on this computer (paste a new key to replace it)" : "Paste your temporary Webex key"}
              />
              <p className="text-small text-text-secondary">
                You can copy this key from your account on developer.webex.com. The guide below shows exactly where to find it.
              </p>
              {temporaryKeySaved && <p className="text-small text-status-success">A temporary Webex key is already saved on this computer.</p>}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={handleSaveWebexToken}
                disabled={savingWebexToken}
                className="rounded-input bg-primary px-4 py-2 text-body font-medium text-white hover:bg-primary-hover disabled:opacity-50"
              >
                {savingWebexToken ? "Saving..." : "Save temporary key"}
              </button>
              <Link
                href="/settings/webex-help#temporary-key"
                className="rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB]"
              >
                How to get this key
              </Link>
            </div>
          </SetupCard>

          <SetupCard
            title="Stay signed in with Webex"
            description="This takes a little longer to set up once. Webex needs this app to identify itself before it can sign you in and hand your meeting data back to this computer."
          >
            <div className="space-y-2">
              <label className="block text-table-header text-text-primary">Webex App ID (Client ID)</label>
              <input
                type="text"
                value={webexClientId}
                onChange={(e) => setWebexClientId(e.target.value)}
                className="w-full rounded-input border border-border px-3 py-2 text-body"
                placeholder={appIdSaved ? "Saved on this computer (enter a new value to replace it)" : "Paste your Webex App ID (Client ID)"}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-table-header text-text-primary">Webex App Secret (Client Secret)</label>
              <input
                type="password"
                value={webexClientSecret}
                onChange={(e) => setWebexClientSecret(e.target.value)}
                className="w-full rounded-input border border-border px-3 py-2 text-body"
                placeholder={appSecretSaved ? "Saved on this computer (enter a new value to replace it)" : "Paste your Webex App Secret (Client Secret)"}
              />
              <p className={`text-small ${signInSetupMessageClass}`}>{signInSetupMessage}</p>
              {(appIdSaved || appSecretSaved) && (
                <p className="text-small text-text-secondary">
                  Saved on this computer:
                  {appIdSaved ? " App ID (Client ID)" : ""}
                  {appIdSaved && appSecretSaved ? " and" : ""}
                  {appSecretSaved ? " App Secret (Client Secret)" : ""}.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={handleSaveWebexOAuthCredentials}
                disabled={savingWebexOAuthCredentials}
                className="rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                {savingWebexOAuthCredentials ? "Saving..." : "Save sign-in setup"}
              </button>
              <button
                type="button"
                onClick={handleBeginWebexLogin}
                disabled={loginButtonDisabled}
                className="rounded-input bg-primary px-4 py-2 text-body font-medium text-white hover:bg-primary-hover disabled:opacity-50"
              >
                {startingWebexLogin ? "Opening Webex..." : oauthConfigState === "loading" ? "Checking sign-in setup..." : "Login with Webex"}
              </button>
              <Link
                href="/settings/webex-help#stay-signed-in"
                className="rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB]"
              >
                Help with sign-in setup
              </Link>
            </div>
          </SetupCard>

          <div className="flex flex-col gap-3 rounded-card border border-button-dangerBorder bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-section-title text-text-primary">Reset Webex on this computer</h3>
              <p className="mt-1 text-small text-text-secondary">
                This removes your temporary key, saved sign-in setup, and current Webex session.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearWebexCredentials}
              disabled={clearingWebex}
              className="shrink-0 rounded-input border border-button-dangerBorder px-4 py-2 text-body font-medium text-button-dangerText hover:bg-status-error/5 disabled:opacity-50"
            >
              {clearingWebex ? "Clearing..." : "Clear Webex setup"}
            </button>
          </div>
        </div>
      </CardSection>

      <CardSection title="LLM Client">
        <p className="mb-4 text-small text-text-secondary">
          After the app copies the prompt and transcript to your clipboard, it opens this URL in a new browser tab.
        </p>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-table-header text-text-primary">LLM Client URL</label>
            <select
              value={llmClientSelectValue}
              onChange={(e) => {
                clearLlmSavedState();
                setLlmClientUrl(e.target.value);
              }}
              className="w-full rounded-input border border-border bg-white px-3 py-2 text-body"
            >
              {llmClientOptions.map((option) => (
                <option key={`${option.label}-${option.url}`} value={option.url}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <label className="block text-table-header text-text-primary">Add Custom URL</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newLlmClientUrl}
                onChange={(e) => {
                  clearLlmSavedState();
                  setNewLlmClientUrl(e.target.value);
                }}
                className="w-full rounded-input border border-border px-3 py-2 text-body"
                placeholder="https://your-approved-llm.example.com/"
              />
              <button
                type="button"
                onClick={handleAddLlmClientUrl}
                className="shrink-0 rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB]"
              >
                Add URL
              </button>
            </div>
          </div>
          <p className="text-small text-text-secondary">
            Examples: your approved ChatGPT workspace, Claude, Gemini, or an internal company LLM portal.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveLlmClient}
              disabled={savingLlmClient}
              className="rounded-input bg-primary px-4 py-2 text-body font-medium text-white hover:bg-primary-hover disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={handleResetLlmClientDefaults}
              disabled={savingLlmClient}
              className="rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB]"
            >
              {savingLlmClient ? "Saving..." : "Reset to Default"}
            </button>
            {llmSaved && <span className="text-body text-status-success self-center">Saved</span>}
          </div>
        </div>
      </CardSection>

      <CardSection title="Local Data">
        <div className="space-y-4">
          <div>
            <p className="mb-3 text-small text-text-secondary">Clear cached transcripts and meeting data from this machine.</p>
            <button
              type="button"
              onClick={handleClearLocalData}
              className="rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB]"
            >
              Clear Local Data
            </button>
          </div>
          <div className="border-t border-border pt-4">
            <p className="mb-3 text-small text-text-secondary">
              Delete all local user data and reset prompts, credentials, transcript cache, and meeting cache to application defaults.
            </p>
            <button
              type="button"
              onClick={handleRequestResetAllData}
              disabled={resettingAllData}
              className="rounded-input border border-button-dangerBorder px-4 py-2 text-body font-medium text-button-dangerText hover:bg-status-error/5 disabled:opacity-50"
            >
              {resettingAllData ? "Deleting..." : "Delete All Local Data"}
            </button>
          </div>
        </div>
      </CardSection>

      {showResetAllDataConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-all-data-title"
            className="w-full max-w-lg rounded-card border border-border bg-app-surface p-5 shadow-card"
          >
            <h2 id="reset-all-data-title" className="text-section-title text-text-primary">
              Confirm Delete All Local Data
            </h2>
            <p className="mt-2 text-body text-text-secondary">
              This will delete local prompts, saved credentials, transcript cache, and meeting cache and reset the app to defaults.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelResetAllData}
                disabled={resettingAllData}
                className="rounded-input border border-button-secondaryBorder px-4 py-2 text-body font-medium text-button-secondaryText hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetAllData}
                disabled={resettingAllData}
                className="rounded-input border border-button-dangerBorder px-4 py-2 text-body font-medium text-button-dangerText hover:bg-status-error/5 disabled:opacity-50"
              >
                {resettingAllData ? "Deleting..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
