"use client";

import { useEffect, useState } from "react";

/**
 * Boot splash: shows "کھل رہا ہے…" immediately (so a slow bundle never looks
 * like a white screen) and disappears once the app mounts. If JS never runs,
 * the splash stays visible with a plain message instead of a blank page.
 */
export default function BootSplash() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (mounted) return null;
  return (
    <div
      id="boot-splash"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-emerald-700 text-white"
    >
      <div className="text-3xl font-bold">School OS</div>
      <div className="text-lg">کھل رہا ہے…</div>
      <div className="h-2 w-48 overflow-hidden rounded-full bg-emerald-600">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-white" />
      </div>
    </div>
  );
}
