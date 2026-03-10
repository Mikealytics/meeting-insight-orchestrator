"use client";

export function CardSection({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-app-surface rounded-card border border-border p-5 ${className}`}>
      {title && (
        <h2 className="text-section-title text-text-primary mb-4">{title}</h2>
      )}
      {children}
    </section>
  );
}
