"use client";

import { useEffect } from "react";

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
          className="absolute left-4 top-4 rounded bg-white/90 px-3 py-1.5 text-sm font-medium text-gray-900 shadow hover:bg-white"
          onClick={(e) => e.stopPropagation()}
        >
          Download flyer
        </a>
      )}
      <img
        src={src}
        alt={alt}
        className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
