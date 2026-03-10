import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/Sidebar";
import { Header } from "@/components/Header";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Meeting Insight Orchestrator | Michael Joyce",
  description: "AI-enabled meeting workflow automation for turning Webex recordings and transcripts into structured LLM-ready outputs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.className} min-h-screen bg-app-bg text-text-primary`}>
        <div className="flex h-screen">
          <Sidebar />
          <div className="flex flex-col flex-1 overflow-hidden">
            <Header />
            <main className="flex-1 overflow-auto p-8">{children}</main>
            <footer className="shrink-0 px-8 py-3 border-t border-border bg-app-surface text-[12px] text-text-muted">
              Meeting Insight Orchestrator · Designed and built by Michael Joyce
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
