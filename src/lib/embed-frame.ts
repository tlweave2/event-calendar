"use client";

/**
 * Talks to public/embed.js on the host page, for embeds that opt in to
 * auto-fit height. The embed tells the host how tall its content is, and the
 * host tells the embed which part of the iframe is on screen, so pop-ups open
 * where the visitor is looking. A plain iframe without the script ignores
 * all of this, so older embed codes keep working as before.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

export type HostViewport = { top: number; height: number };

const HEIGHT_MESSAGE = "eventful:height";
const VIEWPORT_MESSAGE = "eventful:viewport";

let viewport: HostViewport | null = null;
const listeners = new Set<() => void>();
let listening = false;

function startListening() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || window.parent === window) return;
    const data = event.data as { type?: unknown; top?: unknown; height?: unknown } | null;
    if (!data || data.type !== VIEWPORT_MESSAGE) return;
    const top = Number(data.top);
    const height = Number(data.height);
    if (!Number.isFinite(top) || !Number.isFinite(height) || height <= 0) return;
    viewport = { top: Math.max(0, top), height };
    listeners.forEach((l) => l());
  });
}

/** The part of the iframe the host page shows, when embed.js reports it. */
export function useHostViewport(): HostViewport | null {
  return useSyncExternalStore(
    (cb) => {
      startListening();
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => viewport,
    () => null,
  );
}

/** Reports the content's height to the host page while inside an iframe. */
export function useReportHeight(element: HTMLElement | null, extra = 0) {
  useEffect(() => {
    if (!element || typeof window === "undefined" || window.parent === window) return;
    startListening();
    let last = 0;
    const send = () => {
      const height = Math.ceil(element.getBoundingClientRect().height + extra);
      if (Math.abs(height - last) < 2) return;
      last = height;
      window.parent.postMessage({ type: HEIGHT_MESSAGE, height, href: location.href }, "*");
    };
    send();
    const observer = new ResizeObserver(send);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, extra]);
}

/** True on screens narrower than Tailwind's sm breakpoint. */
export function useIsNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}
