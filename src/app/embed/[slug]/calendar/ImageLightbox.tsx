"use client";

import { useEffect } from "react";
import { useHostViewport } from "@/lib/embed-frame";

export default function ImageLightbox({
  src,
  alt,
  onClose,
  downloadHref,
}: {
  src: string;
  alt: string;
  onClose: () => void;
  /** Where to download the full flyer; no button when null or missing. */
  downloadHref?: string | null;
}) {
  const viewport = useHostViewport();
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
      style={viewport ? { top: viewport.top, height: viewport.height, bottom: "auto" } : undefined}
      onClick={onClose}
    >
      <button
        className="absolute right-4 top-4 text-3xl text-white opacity-80 hover:opacity-100"
        onClick={onClose}
        aria-label="Close"
      >
        ×
      </button>
      {downloadHref && (
        <a
          href={downloadHref}
          download
          aria-label="Download flyer"
          title="Download flyer"
          className="absolute left-4 top-5 text-white opacity-60 hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12" />
            <path d="m7 10 5 5 5-5" />
            <path d="M5 21h14" />
          </svg>
        </a>
      )}
      <img
        src={src}
        alt={alt}
        className="max-h-full max-w-[90vw] rounded-lg object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
