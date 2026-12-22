"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { ListeningUnitSummary } from "@/app/api/listening/route";

const LEVEL_LABELS_UK: Record<string, string> = {
  A2: "Рівень A2",
  B1: "Рівень B1",
  B2: "Рівень B2",
  C1: "Рівень C1",
};

const LEVEL_ORDER = ["A2", "B1", "B2", "C1"];

export default function ListeningListPage() {
  const [units, setUnits] = useState<ListeningUnitSummary[] | null>(null);

  useEffect(() => {
    void api<{ units: ListeningUnitSummary[] }>("/api/listening").then((d) => setUnits(d.units));
  }, []);

  if (!units) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-2xl font-bold">Аудіювання</h1>
        <div className="card p-4">Завантажую…</div>
      </div>
    );
  }

  const groups = new Map<string, ListeningUnitSummary[]>();
  for (const u of units) {
    if (!groups.has(u.level)) groups.set(u.level, []);
    groups.get(u.level)!.push(u);
  }
  const orderedLevels = LEVEL_ORDER.filter((l) => groups.has(l));

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">Аудіювання</h1>
      <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
        Окрема практика розуміння на слух — діалоги й монологи з вправами. Це
        додатковий трек, не пов'язаний з основним прогресом уроків: обирай
        будь-який юніт у будь-якому порядку.
      </p>
      {orderedLevels.map((level) => (
        <section key={level} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold" style={{ color: "var(--ink-soft)" }}>
            {LEVEL_LABELS_UK[level] ?? level}
          </h2>
          {groups.get(level)!.map((u) => (
            <Link key={u.id} href={`/listening/player?id=${u.id}`} className="card flex items-center gap-3 p-3">
              <div className="text-xl">{u.kind === "dialogue" ? "🗣️" : "🎙️"}</div>
              <div className="flex-1">
                <div className="font-semibold">
                  {u.titleUk} · {u.title}
                </div>
                <div className="text-xs" style={{ color: "var(--ink-soft)" }}>
                  {u.kind === "dialogue" ? "Діалог" : "Монолог"} · {u.lineCount}{" "}
                  {u.kind === "dialogue" ? "реплік" : "частина"}
                </div>
              </div>
              <div className="text-sm" style={{ color: "var(--accent)" }}>
                Почати →
              </div>
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
