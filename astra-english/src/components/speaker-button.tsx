"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { base64ToUrl } from "@/lib/audio-client";
import { api } from "@/lib/client";

type Status = "idle" | "loading" | "error-budget" | "error";

/** Small "🔊" icon button that fetches teacher-voice TTS for a word or phrase and plays it. */
export function SpeakerButton({
  text,
  size = "md",
  label,
}: {
  /** The English word or phrase to pronounce. */
  text: string;
  size?: "sm" | "md";
  /** Accessible label override, e.g. for the flashcard's example sentence. */
  label?: string;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const urlRef = useRef<string | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    },
    [],
  );

  const play = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      // The button often sits inside a clickable flashcard; don't let the
      // click also flip the card or trigger a parent handler.
      e.preventDefault();
      e.stopPropagation();
      if (status === "loading" || !text.trim()) return;

      setStatus("loading");
      try {
        const data = await api<{ audioB64: string }>("/api/vocab/audio", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const url = base64ToUrl(data.audioB64);
        urlRef.current = url;
        const audio = new Audio(url);
        setStatus("idle");
        await audio.play().catch(() => {});
      } catch (err) {
        const payload = (err as { payload?: { error?: string } } | undefined)?.payload;
        setStatus(payload?.error === "budget_blocked" ? "error-budget" : "error");
        resetTimerRef.current = setTimeout(() => setStatus("idle"), 3000);
      }
    },
    [status, text],
  );

  const icon = status === "loading" ? "⏳" : status === "idle" ? "🔊" : "⚠️";
  const title =
    status === "error-budget"
      ? "Сьогоднішній ліміт озвучки вичерпано, спробуй пізніше"
      : status === "error"
        ? "Не вдалося відтворити, спробуй ще раз"
        : (label ?? `Прослухати: ${text}`);

  return (
    <button
      type="button"
      onClick={play}
      disabled={status === "loading"}
      aria-label={title}
      title={title}
      className={`speaker-btn ${size === "sm" ? "speaker-btn-sm" : ""} ${
        status.startsWith("error") ? "speaker-btn-error" : ""
      }`}
    >
      {icon}
    </button>
  );
}
