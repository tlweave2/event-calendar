"use client";

import { useState, type ReactNode } from "react";
import { useReportHeight } from "@/lib/embed-frame";

/**
 * Wraps an embed's content and reports its height to the host page, so
 * embed.js can size the iframe to fit. `padding` is the outer page's top
 * plus bottom padding in pixels.
 */
export default function EmbedFrame({ padding, children }: { padding: number; children: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useReportHeight(el, padding);
  return <div ref={setEl}>{children}</div>;
}
