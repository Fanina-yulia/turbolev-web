"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Card, Stat } from "@/components/ui";
import { ThemeToggle } from "@/components/theme-toggle";

type Usage = {
  todayUsd: number;
  monthUsd: number;
  byKind: { kind: string; usd: number }[];
  last14Days: { date: string; usd: number }[];
};
type Config = {
  caps: { dayUsd: number; monthUsd: number };
  models: { stt: string; chatFast: string; chatSmart: string; tts: string };
  voice: { name: string; speed: number };
  dailyMinutes: number;
};
type Progress = { level: string | null; unitsDone: number; lessons: number; words: number };

const KIND_LABELS: Record<string, string> = {
  stt: "Розпізнавання",
  chat_fast: "Викладач (швидка модель)",
  chat_smart: "Розбори (сильна модель)",
  tts: "Озвучення",
};

export default function AdminPage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void api<Usage>("/api/admin/usage").then(setUsage);
    void api<Config>("/api/admin/settings").then(setCfg);
    void api<Progress>("/api/progress").then(setProgress);
  }, []);

  async function save(update: Partial<Config>) {
    setSaved("");
    setError("");
    try {
      const next = await api<Config>("/api/admin/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(update),
      });
      setCfg(next);
      setSaved("Збережено");
      setTimeout(() => setSaved(""), 2000);
    } catch {
      setError("Не збереглося: перевір значення.");
    }
  }

  const maxUsd = Math.max(0.1, ...(usage?.last14Days.map((d) => d.usd) ?? []));

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Адмінка</h1>
        <div className="flex items-center gap-2">
          <a href="/" className="btn-quiet btn text-sm">
            ← До застосунку
          </a>
          <ThemeToggle />
        </div>
      </header>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat value={`$${usage?.todayUsd ?? "…"}`} label="сьогодні" />
        <Stat value={`$${usage?.monthUsd ?? "…"}`} label="цього місяця" />
        <Stat value={progress?.lessons ?? "…"} label="уроків" />
        <Stat value={progress?.level ?? "—"} label="рівень учениці" />
      </section>

      <Card>
        <h2 className="mb-3 font-semibold">Витрати за 14 днів</h2>
        {usage && usage.last14Days.length > 0 ? (
          <div className="flex items-end gap-1" style={{ height: 100 }}>
            {usage.last14Days.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t"
                  style={{
                    height: `${Math.max(3, (d.usd / maxUsd) * 85)}px`,
                    background: "var(--accent)",
                  }}
                  title={`${d.date}: $${d.usd}`}
                />
                <span className="text-[10px]" style={{ color: "var(--ink-soft)" }}>
                  {d.date.slice(8)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
            Витрат поки немає.
          </p>
        )}
        {usage && usage.byKind.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {usage.byKind.map((k) => (
              <li key={k.kind} className="flex justify-between">
                <span>{KIND_LABELS[k.kind] ?? k.kind}</span>
                <span>${k.usd}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {cfg && (
        <Card>
          <h2 className="mb-3 font-semibold">Налаштування</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              Денна стеля, $
              <input
                type="number"
                step="0.1"
                min="0.1"
                defaultValue={cfg.caps.dayUsd}
                onBlur={(e) =>
                  save({ caps: { ...cfg.caps, dayUsd: Number(e.target.value) } })
                }
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Місячна стеля, $
              <input
                type="number"
                step="1"
                min="1"
                defaultValue={cfg.caps.monthUsd}
                onBlur={(e) =>
                  save({ caps: { ...cfg.caps, monthUsd: Number(e.target.value) } })
                }
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Модель викладача (швидка)
              <input
                type="text"
                defaultValue={cfg.models.chatFast}
                onBlur={(e) => save({ models: { ...cfg.models, chatFast: e.target.value } })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Модель розборів (сильна)
              <input
                type="text"
                defaultValue={cfg.models.chatSmart}
                onBlur={(e) => save({ models: { ...cfg.models, chatSmart: e.target.value } })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Голос Emma
              <select
                defaultValue={cfg.voice.name}
                onChange={(e) => save({ voice: { ...cfg.voice, name: e.target.value } })}
              >
                <option value="marin">Marin — жіночий, теплий (рекомендовано)</option>
                <option value="coral">Coral — жіночий, енергійний</option>
                <option value="nova">Nova — жіночий, м'який</option>
                <option value="shimmer">Shimmer — жіночий, спокійний</option>
                <option value="sage">Sage — жіночий, розважливий</option>
                <option value="alloy">Alloy — нейтральний</option>
                <option value="cedar">Cedar — чоловічий, теплий</option>
                <option value="echo">Echo — чоловічий</option>
                <option value="onyx">Onyx — чоловічий, низький</option>
                <option value="fable">Fable — британський акцент</option>
                <option value="ballad">Ballad — виразний</option>
                <option value="ash">Ash — впевнений</option>
                <option value="verse">Verse — живий</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Швидкість мовлення: ×{cfg.voice.speed}
              <input
                type="range"
                step="0.05"
                min="0.5"
                max="1.5"
                defaultValue={cfg.voice.speed}
                onMouseUp={(e) =>
                  save({ voice: { ...cfg.voice, speed: Number((e.target as HTMLInputElement).value) } })
                }
                onTouchEnd={(e) =>
                  save({ voice: { ...cfg.voice, speed: Number((e.target as HTMLInputElement).value) } })
                }
              />
            </label>
          </div>
          <div className="mt-2 h-5 text-sm">
            {saved && <span style={{ color: "var(--ok)" }}>{saved}</span>}
            {error && <span style={{ color: "var(--warn)" }}>{error}</span>}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">Визначення рівня</h2>
        <p className="mb-3 text-sm" style={{ color: "var(--ink-soft)" }}>
          Якщо перше визначення рівня пройшло невдало (шум, випадкові відповіді),
          його можна скинути — при наступному вході учениця пройде співбесіду з
          Emma заново. Прогрес уроків і словник не видаляються.
        </p>
        <button
          className="btn"
          onClick={async () => {
            if (!window.confirm("Скинути визначення рівня? Учениця пройде співбесіду заново.")) return;
            try {
              await api("/api/admin/diagnostics", { method: "POST" });
              setSaved("Скинуто. Співбесіда почнеться при наступному вході.");
              setError("");
            } catch {
              setError("Не вдалося скинути.");
            }
          }}
        >
          Повторити визначення рівня
        </button>
        <div className="mt-2 h-5 text-sm">
          {saved && <span style={{ color: "var(--ok)" }}>{saved}</span>}
          {error && <span style={{ color: "var(--warn)" }}>{error}</span>}
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Страховка в кабінеті OpenAI</h2>
        <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
          Застосунок сам зупиняє уроки на денній і місячній стелі, але варто мати
          жорсткий ліміт і на боці OpenAI: platform.openai.com → Settings →
          Billing → Usage limits. Постав там Monthly budget трохи вище за
          місячну стелю (наприклад, $30) — тоді несподіваного рахунку не буде за
          жодних обставин.
        </p>
      </Card>
    </div>
  );
}
