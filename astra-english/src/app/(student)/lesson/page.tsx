"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { VoiceSession } from "@/components/voice-session";
import type { Mode } from "@/lib/prompts";

function LessonInner() {
  const params = useSearchParams();
  const raw = params.get("mode");
  const mode: Mode = ["free", "intensive", "beginner", "immersion"].includes(raw ?? "")
    ? (raw as Mode)
    : "free";
  return <VoiceSession kind="lesson" mode={mode} />;
}

export default function LessonPage() {
  return (
    <Suspense>
      <LessonInner />
    </Suspense>
  );
}
