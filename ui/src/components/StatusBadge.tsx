"use client";

import { mapTranscriptStatus } from "@/lib/meetings";

type Status = string;

export function StatusBadge({ status }: { status: Status }) {
  const label = mapTranscriptStatus(status);
  const bg = label === "Saved"
    ? "bg-status-success/10 text-status-success"
    : label === "Processing"
      ? "bg-primary/10 text-primary"
      : label === "Ready"
        ? "bg-text-muted/15 text-text-secondary"
        : "bg-status-error/10 text-status-error";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-small font-medium ${bg}`}>
      {label}
    </span>
  );
}
