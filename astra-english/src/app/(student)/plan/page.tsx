"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/client";

type PlanUnit = {
  id: string;
  level: string;
  title: string;
  titleUk: string;
  status: "passed" | "current" | "locked";
  bestScore: number | null;
};

const LEVEL_LABELS_UK: Record<string, string> = {
  A2: "Рівень A2",
  B1: "Рівень B1",
  B2: "Рівень B2",
  C1: "Рівень C1",
};

export default function PlanPage() {
  const [units, setUnits] = useState<PlanUnit[] | null>(null);

  useEffect(() => {
    void api<{ units: PlanUnit[] }>("/api/plan").then((d) => setUnits(d.units));
  }, []);

  if (!units) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-2xl font-bold">План навчання</h1>
        <div className="card p-4">Завантажую…</div>
      </div>
    );
  }

  const groups = new Map<string, PlanUnit[]>();
  for (const u of units) {
    if (!groups.has(u.level)) groups.set(u.level, []);
    groups.get(u.level)!.push(u);
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">План навчання</h1>
      <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
        Пройдені теми позначені галочкою, поточна — підсвічена, наступні відкриються
        після 70%+ за урок.
      </p>
      <Link
        href="/listening"
        className="card flex items-center gap-3 p-3"
        style={{ borderColor: "var(--accent)" }}
      >
        <div className="text-xl">🎧</div>
        <div className="flex-1">
          <div className="font-semibold">Аудіювання</div>
          <div className="text-xs" style={{ color: "var(--ink-soft)" }}>
            Окремий трек: діалоги й монологи з вправами, у будь-якому порядку —
            не пов&apos;язаний з прогресом нижче
          </div>
        </div>
        <div className="text-sm" style={{ color: "var(--accent)" }}>
          Перейти →
        </div>
      </Link>
      {[...groups.entries()].map(([level, levelUnits]) => (
        <section key={level} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold" style={{ color: "var(--ink-soft)" }}>
            {LEVEL_LABELS_UK[level] ?? level}
          </h2>
          {levelUnits.map((u) => (
            <div
              key={u.id}
              className="card flex items-center gap-3 p-3"
              style={
                u.status === "current"
                  ? { borderColor: "var(--accent)", background: "var(--accent-soft)" }
                  : u.status === "locked"
                    ? { opacity: 0.55 }
                    : undefined
              }
            >
              <div className="text-xl">
                {u.status === "passed" ? "✅" : u.status === "current" ? "🎯" : "🔒"}
              </div>
              <div className="flex-1">
                <div className="font-semibold">
                  {u.titleUk} · {u.title}
                </div>
                {u.status === "passed" && u.bestScore !== null && (
                  <div className="text-xs" style={{ color: "var(--ink-soft)" }}>
                    Результат: {Math.round(u.bestScore * 100)}%
                  </div>
                )}
                {u.status === "current" && (
                  <div className="text-xs" style={{ color: "var(--accent)" }}>
                    Сьогоднішня тема
                  </div>
                )}
              </div>
              {u.status === "current" && (
                <a href="/" className="btn px-3 py-1.5 text-sm">
                  До уроку
                </a>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
