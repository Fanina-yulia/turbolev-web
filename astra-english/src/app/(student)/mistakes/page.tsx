"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Card } from "@/components/ui";

type Group = {
  category: string;
  items: { id: number; original: string; corrected: string; explanationUk: string }[];
};

export default function MistakesPage() {
  const [groups, setGroups] = useState<Group[] | null>(null);

  useEffect(() => {
    void api<{ groups: Group[] }>("/api/mistakes").then((d) => setGroups(d.groups));
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">Мої помилки</h1>
      {groups === null ? (
        <Card>Завантажую…</Card>
      ) : groups.length === 0 ? (
        <Card>
          Тут збиратимуться помилки з уроків разом із поясненнями. Поки що журнал
          порожній — і це чудово!
        </Card>
      ) : (
        groups.map((g) => (
          <section key={g.category} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">
              {g.category}{" "}
              <span className="text-sm font-normal" style={{ color: "var(--ink-soft)" }}>
                · {g.items.length}
              </span>
            </h2>
            {g.items.map((m) => (
              <div key={m.id} className="card p-3 text-sm">
                <div className="line-through" style={{ color: "var(--warn)" }}>
                  {m.original}
                </div>
                <div className="font-medium" style={{ color: "var(--ok)" }}>
                  {m.corrected}
                </div>
                <div style={{ color: "var(--ink-soft)" }}>{m.explanationUk}</div>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
