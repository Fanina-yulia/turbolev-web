"use client";

import { useEffect, useState } from "react";
import { MODE_LABELS_UK } from "@/lib/prompts";
import type { Mode } from "@/lib/prompts";

const MODES = Object.keys(MODE_LABELS_UK) as Mode[];

export function StartLesson() {
  const [mode, setMode] = useState<Mode>("free");

  useEffect(() => {
    const stored = localStorage.getItem("mode") as Mode | null;
    if (stored && MODES.includes(stored)) setMode(stored);
  }, []);

  function pick(m: Mode) {
    setMode(m);
    try {
      localStorage.setItem("mode", m);
    } catch {
      // fine without persistence
    }
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <a
        href={`/lesson?mode=${mode}`}
        className="btn h-40 w-40 flex-col rounded-full text-lg shadow-lg"
        style={{ boxShadow: "0 12px 30px color-mix(in srgb, var(--accent) 35%, transparent)" }}
      >
        <span className="text-4xl">🎙️</span>
        Почати урок
      </a>
      <div className="flex w-full flex-col gap-2">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => pick(m)}
            className="card flex items-center justify-between px-4 py-3 text-left"
            style={
              m === mode
                ? { borderColor: "var(--accent)", background: "var(--accent-soft)" }
                : undefined
            }
          >
            <span>
              <span className="block font-semibold">{MODE_LABELS_UK[m].name}</span>
              <span className="block text-sm" style={{ color: "var(--ink-soft)" }}>
                {MODE_LABELS_UK[m].hint}
              </span>
            </span>
            {m === mode && <span style={{ color: "var(--accent)" }}>✓</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
