"use client";

import { useState } from "react";

export function CodeChip({ code, big = false }: { code: string; big?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button className={`code-chip${big ? " code-big" : ""}`} type="button" onClick={() => void copy()} aria-label={`Invite code ${code.split("").join(" ")}. Tap to copy.`}>
      {code}
      <small>{copied ? "Copied ✓" : "Copy"}</small>
    </button>
  );
}
