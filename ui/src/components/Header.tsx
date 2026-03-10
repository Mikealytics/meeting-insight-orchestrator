"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSettings, getWebexProfile } from "@/lib/api";
import { WEBEX_PROFILE_REFRESH_EVENT } from "@/lib/constants";

type WebexProfile = {
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  emails?: string[] | null;
  avatar?: string | null;
};

type ConnectionState = "loading" | "connected" | "disconnected" | "error";

function getDisplayName(profile: WebexProfile | null): string {
  if (!profile) return "Unknown Webex User";
  const displayName = (profile.displayName || "").trim();
  if (displayName) return displayName;

  const firstName = (profile.firstName || "").trim();
  const lastName = (profile.lastName || "").trim();
  const fullName = `${firstName} ${lastName}`.trim();
  if (fullName) return fullName;

  const email = (profile.emails || []).find((value) => (value || "").trim()) || "";
  if (email.trim()) return email.trim();
  return "Unknown Webex User";
}

function getInitials(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9@._\-\s]/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.includes("@")) {
    const local = cleaned.split("@")[0];
    const tokens = local.split(/[._\-\s]+/).filter(Boolean);
    return tokens.slice(0, 2).map((token) => token[0]?.toUpperCase() || "").join("");
  }
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  return tokens.slice(0, 2).map((token) => token[0]?.toUpperCase() || "").join("");
}

function GenericUserIcon() {
  return (
    <svg className="w-4 h-4 text-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 12a4 4 0 100-8 4 4 0 000 8z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 20a8 8 0 0116 0" />
    </svg>
  );
}

function Avatar({
  imageUrl,
  initials,
  forceGeneric = false,
}: {
  imageUrl?: string | null;
  initials?: string;
  forceGeneric?: boolean;
}) {
  const baseClass = "w-8 h-8 rounded-full border border-border shrink-0 flex items-center justify-center bg-[#F9FAFB]";
  if (imageUrl) {
    // Remote avatar domains vary by Webex tenant, so keep a plain img element here.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" className={`${baseClass} object-cover`} />;
  }
  if (!forceGeneric && initials) {
    return <span className={`${baseClass} text-[12px] font-semibold text-text-secondary`}>{initials}</span>;
  }
  return (
    <span className={baseClass}>
      <GenericUserIcon />
    </span>
  );
}

function WebexConnectionHeader() {
  const [state, setState] = useState<ConnectionState>("loading");
  const [profile, setProfile] = useState<WebexProfile | null>(null);

  const loadProfile = useCallback(() => {
    let active = true;
    setState("loading");
    getSettings()
      .then(async (settings) => {
        if (!active) return;
        if (!settings?.webex_token_present) {
          setProfile(null);
          setState("disconnected");
          return;
        }

        const data = await getWebexProfile();
        if (!active) return;
        setProfile(data || null);
        setState("connected");
      })
      .catch(() => {
        if (!active) return;
        setProfile(null);
        setState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const handleProfileRefresh = () => {
      loadProfile();
    };
    window.addEventListener(WEBEX_PROFILE_REFRESH_EVENT, handleProfileRefresh);
    return () => {
      window.removeEventListener(WEBEX_PROFILE_REFRESH_EVENT, handleProfileRefresh);
    };
  }, [loadProfile]);

  const displayName = useMemo(() => getDisplayName(profile), [profile]);
  const initials = useMemo(() => getInitials(displayName), [displayName]);

  if (state === "loading") {
    return (
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 rounded-full bg-[#E5E7EB] animate-pulse" />
        <div className="space-y-1">
          <div className="w-28 h-3 rounded bg-[#E5E7EB] animate-pulse" />
          <div className="w-20 h-2.5 rounded bg-[#E5E7EB] animate-pulse" />
        </div>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <div className="px-2.5 py-1 rounded-input border border-status-error/35 bg-status-error/10 text-[12px] text-status-error font-medium">
          Webex connection issue. Review connection settings in the Settings tab.
        </div>
        <div className="flex items-center gap-2.5">
          <Avatar forceGeneric />
          <div className="leading-tight">
            <div className="text-body text-text-primary font-medium">Webex User</div>
            <div className="text-[12px] text-text-muted">Connection unavailable</div>
          </div>
        </div>
      </div>
    );
  }

  if (state === "disconnected") {
    return (
      <div className="flex items-center gap-2.5">
        <Avatar forceGeneric />
        <div className="leading-tight">
          <div className="text-body text-text-primary font-medium">Webex User</div>
          <div className="text-[12px] text-text-muted">Not connected</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <Avatar imageUrl={profile?.avatar} initials={initials} />
      <div className="leading-tight">
        <div className="text-body text-text-primary font-medium">{displayName}</div>
        <div className="text-[12px] text-text-muted">Connected to Webex</div>
      </div>
      <span className="w-2 h-2 rounded-full bg-status-success" title="Connected to Webex" />
    </div>
  );
}

export function Header() {
  return (
    <header className="h-16 shrink-0 flex items-center justify-between px-6 bg-app-surface border-b border-border">
      <div className="min-w-0 flex items-center gap-3.5 pr-4">
        <Image
          src="/brand/meeting-insight-logo.svg"
          alt="Meeting Insight Orchestrator logo"
          width={32}
          height={32}
          className="h-8 w-8 shrink-0 object-contain"
        />
        <h1 className="truncate whitespace-nowrap text-app-title text-text-primary tracking-[-0.01em]">
          Meeting Insight Orchestrator
        </h1>
      </div>
      <Link
        href="/settings"
        aria-label="Open Settings to manage your Webex connection"
        title="Open Settings"
        className="rounded-input px-2 py-1 transition-colors hover:bg-app-sidebar focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <WebexConnectionHeader />
      </Link>
    </header>
  );
}
