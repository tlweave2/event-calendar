"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";

const MAX_BYTES = 5 * 1024 * 1024;

/** Upload one image to storage and report its public URL (or null when removed). */
export default function ImageUploadField({
  label,
  hint,
  value,
  onChange,
  onError,
  onUploadingChange,
  darkMode = false,
}: {
  label: string;
  hint?: string;
  value: string | null;
  onChange: (url: string | null) => void;
  onError: (message: string | null) => void;
  onUploadingChange?: (uploading: boolean) => void;
  darkMode?: boolean;
}) {
  const [uploading, setUploading] = useState(false);

  const setBusy = (busy: boolean) => {
    setUploading(busy);
    onUploadingChange?.(busy);
  };

  const handleFile = async (file: File) => {
    if (file.size > MAX_BYTES) {
      onError("Image must be 5MB or smaller.");
      return;
    }
    setBusy(true);
    onError(null);
    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
      });
      if (!res.ok) throw new Error("upload-url-failed");
      const { uploadUrl, publicUrl } = await res.json();
      const put = await fetch(uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      if (!put.ok) throw new Error("upload-failed");
      onChange(publicUrl);
    } catch {
      onError("Image upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label className={darkMode ? "text-gray-200" : ""}>{label}</Label>
      {value && (
        <div className="relative inline-block">
          <img src={value} alt={label} className="h-20 w-20 rounded-md border object-contain bg-white" />
          <button
            type="button"
            aria-label={`Remove ${label.toLowerCase()}`}
            className="absolute -right-2 -top-2 rounded-full border border-gray-200 bg-white p-0.5 text-gray-400 shadow-sm hover:text-red-500"
            onClick={() => onChange(null)}
          >
            ×
          </button>
        </div>
      )}
      <div>
        <label className="cursor-pointer">
          <div className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${darkMode ? "border-gray-600 bg-gray-700 text-gray-200 hover:bg-gray-600" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>
            {uploading ? (
              <>
                <div className="h-3 w-3 animate-spin rounded-full border-2 border-gray-400 border-t-transparent" />
                Uploading...
              </>
            ) : value ? (
              "Replace image"
            ) : (
              "Upload image"
            )}
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleFile(file);
            }}
          />
        </label>
        {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
      </div>
    </div>
  );
}
