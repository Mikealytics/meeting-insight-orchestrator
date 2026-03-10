"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/meetings");
  }, [router]);
  return (
    <div className="flex items-center justify-center min-h-[40vh]">
      <div className="flex items-center gap-2 text-text-secondary">
        <span className="inline-block w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin" />
        <span className="text-body">Redirecting to Meetings...</span>
      </div>
    </div>
  );
}
