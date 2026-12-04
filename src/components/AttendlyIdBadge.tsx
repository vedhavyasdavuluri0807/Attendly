"use client";

import { useState } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";

interface AttendlyIdBadgeProps {
  attendlyId: string;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

export function AttendlyIdBadge({
  attendlyId,
  size = "md",
  showLabel = false,
}: AttendlyIdBadgeProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(attendlyId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for non-secure contexts
      const textarea = document.createElement("textarea");
      textarea.value = attendlyId;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  const textSize =
    size === "lg" ? "text-lg font-bold tracking-wider" : size === "sm" ? "text-xs font-semibold" : "text-sm font-semibold tracking-wide";

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {showLabel && (
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
          Attendly ID
        </span>
      )}
      <div className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 text-indigo-950">
        <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" aria-hidden="true" />
        <code className={`font-mono ${textSize}`} data-testid="attendly-id-value">
          {attendlyId}
        </code>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy Attendly ID ${attendlyId}`}
          className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span className="text-emerald-700">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
