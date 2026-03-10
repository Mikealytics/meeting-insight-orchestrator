"use client";

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="py-12 text-center">
      <p className="text-body text-text-secondary">{message}</p>
    </div>
  );
}
