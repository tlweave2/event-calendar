"use client";

import { useState } from "react";

function CopyRow({ label, hint, url }: { label: string; hint: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium text-gray-800">{label}</p>
      <p className="text-xs text-gray-500">{hint}</p>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm text-gray-800"
        />
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="shrink-0 rounded border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/** Short links for sharing the calendar without a website. */
export default function ShareLinks({ calendarUrl, submitUrl }: { calendarUrl: string; submitUrl: string }) {
  return (
    <section className="mb-8 max-w-2xl space-y-4 rounded-lg border bg-white p-5">
      <div>
        <h2 className="font-medium text-gray-900">Share link</h2>
        <p className="mt-1 text-sm text-gray-500">
          No website needed. Put this link in your Instagram or Facebook bio, a post, an email or a text.
        </p>
      </div>
      <CopyRow label="Your calendar" hint="Opens your full calendar." url={calendarUrl} />
      <CopyRow label="Submit an event" hint="Opens your form for people to send in events." url={submitUrl} />
    </section>
  );
}
