"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Card, Stat } from "@/components/ui";

type Progress = {
  level: string | null;
  unitsDone: number;
  lessons: number;
  words: number;
  minutesByDay: { date: string; minutes: number }[];
};

export default function ProgressPage() {
  const [data, setData] = useState<Progress | null>(null);

  useEffect(() => {
    void api<Progress>("/api/progress").then(setData);
  }, []);

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="text-2xl font-bold">Прогрес</h1>
        <Card>Завантажую…</Card>
      </div>
    );
  }

  const maxMinutes = Math.max(30, ...data.minutesByDay.map((d) => d.minutes));

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">Прогрес</h1>

      <section className="grid grid-cols-2 gap-2">
        <Stat value={data.level ?? "—"} label="рівень (неофіційно)" />
        <Stat value={data.unitsDone} label="тем пройдено" />
        <Stat value={data.lessons} label="уроків" />
        <Stat value={data.words} label="слів у словнику" />
      </section>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold">Хвилини занять</h2>
        {data.minutesByDay.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
            Після перших уроків тут з&apos;явиться графік занять.
          </p>
        ) : (
          <div className="flex items-end gap-1.5" style={{ height: 120 }}>
            {data.minutesByDay.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t-md"
                  style={{
                    height: `${Math.max(4, (d.minutes / maxMinutes) * 100)}px`,
                    background: "var(--accent)",
                  }}
                  title={`${d.date}: ${d.minutes} хв`}
                />
                <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>
                  {d.date.slice(8)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
