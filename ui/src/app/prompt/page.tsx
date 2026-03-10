"use client";

import { useState, useEffect } from "react";
import { getPrompt, savePrompt, resetPrompt } from "@/lib/api";
import { CardSection } from "@/components/CardSection";
import { toErrorMessage } from "@/lib/error";

export default function PromptPage() {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    getPrompt()
      .then((res) => setPrompt(res.prompt || ""))
      .catch((e) => {
        setPrompt("");
        setErrorMessage(toErrorMessage(e, "Failed to load prompt."));
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setErrorMessage(null);
    try {
      await savePrompt(prompt);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to save prompt."));
    }
  };

  const handleReset = async () => {
    setErrorMessage(null);
    try {
      await resetPrompt();
      const res = await getPrompt();
      setPrompt(res.prompt || "");
    } catch (e) {
      setErrorMessage(toErrorMessage(e, "Failed to reset prompt."));
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-text-secondary">
        <span className="inline-block w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin" />
        Loading prompt...
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-app-title text-text-primary">Prompt</h1>
        <p className="text-small text-text-secondary mt-1">
          Set your default prompt for transcript summaries. It is reused when generating the combined payload for your LLM workflow.
        </p>
      </div>
      <CardSection title="Prompt Template">
        {errorMessage && (
          <div className="mb-3 p-3 rounded-input border border-status-error/30 bg-status-error/10 text-status-error text-body">
            {errorMessage}
          </div>
        )}
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={12}
          className="w-full border border-border rounded-input px-3 py-2 text-body font-mono"
          placeholder="You are a meeting assistant..."
        />
        <div className="flex gap-2 mt-3">
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-input bg-primary text-white font-medium text-body hover:bg-primary-hover"
          >
            Save Prompt
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="px-4 py-2 rounded-input border border-button-secondaryBorder text-button-secondaryText font-medium text-body hover:bg-[#F9FAFB]"
          >
            Reset to Default
          </button>
          {saved && <span className="text-body text-status-success self-center">Saved</span>}
        </div>
      </CardSection>
    </div>
  );
}
