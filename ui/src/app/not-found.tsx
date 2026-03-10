import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-xl font-semibold text-text-primary">Page not found</h1>
      <p className="text-sm text-text-secondary">The page you requested could not be found.</p>
      <Link
        href="/meetings"
        className="px-4 py-2 rounded-input text-sm font-medium text-white bg-primary hover:bg-primary-hover"
      >
        Go to Meetings
      </Link>
    </div>
  );
}
