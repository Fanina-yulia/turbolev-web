"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Card } from "@/components/ui";
import { SpeakerButton } from "@/components/speaker-button";

type DueCard = {
  flashcardId: number;
  word: string;
  translationUk: string;
  exampleEn: string;
  ipa: string | null;
};
type Word = { id: number; word: string; translationUk: string; exampleEn: string };

const RATINGS: { rating: 1 | 2 | 3 | 4; label: string }[] = [
  { rating: 1, label: "Не знаю" },
  { rating: 2, label: "Складно" },
  { rating: 3, label: "Знаю" },
  { rating: 4, label: "Легко" },
];

export default function VocabularyPage() {
  const [due, setDue] = useState<DueCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [words, setWords] = useState<Word[]>([]);
  const [query, setQuery] = useState("");

  const loadDue = useCallback(async () => {
    const data = await api<{ cards: DueCard[] }>("/api/vocab/due");
    setDue(data.cards);
  }, []);

  useEffect(() => {
    void loadDue();
  }, [loadDue]);

  useEffect(() => {
    const t = setTimeout(async () => {
      const data = await api<{ words: Word[] }>(
        `/api/vocab/list${query ? `?q=${encodeURIComponent(query)}` : ""}`,
      );
      setWords(data.words);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  async function rate(rating: 1 | 2 | 3 | 4) {
    if (!due?.length) return;
    const card = due[0];
    setFlipped(false);
    setDue(due.slice(1));
    setDoneCount((c) => c + 1);
    await api("/api/vocab/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ flashcardId: card.flashcardId, rating }),
    });
  }

  const card = due?.[0];

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">Словник</h1>

      {due === null ? (
        <Card>Завантажую картки…</Card>
      ) : card ? (
        <section className="flex flex-col gap-3">
          <div className="text-sm" style={{ color: "var(--ink-soft)" }}>
            Повторення: лишилось {due.length}
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
            className="card focusable flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 p-6 text-center"
          >
            {!flipped ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="text-3xl font-bold">{card.word}</div>
                  <SpeakerButton text={card.word} label={`Прослухати слово: ${card.word}`} />
                </div>
                {card.ipa && (
                  <div className="font-mono text-sm" style={{ color: "var(--ink-soft)" }}>
                    {card.ipa}
                  </div>
                )}
                <div className="flex items-center gap-2 text-sm" style={{ color: "var(--ink-soft)" }}>
                  <span>{card.exampleEn}</span>
                  <SpeakerButton
                    text={card.exampleEn}
                    size="sm"
                    label={`Прослухати речення: ${card.exampleEn}`}
                  />
                </div>
                <div className="mt-2 text-xs" style={{ color: "var(--accent)" }}>
                  Торкнись, щоб побачити переклад
                </div>
              </>
            ) : (
              <div className="text-2xl font-semibold">{card.translationUk}</div>
            )}
          </div>
          {flipped && (
            <div className="grid grid-cols-4 gap-2">
              {RATINGS.map((r) => (
                <button
                  key={r.rating}
                  className={`btn text-sm ${r.rating <= 2 ? "btn-quiet" : ""}`}
                  onClick={() => rate(r.rating)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <Card>
          {doneCount > 0
            ? `Готово! Ти повторила ${doneCount} ${doneCount === 1 ? "слово" : "слів"} 🎉`
            : "На сьогодні повторень немає. Нові слова з'являться після уроків."}
        </Card>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Усі слова ({words.length})</h2>
        <input
          type="text"
          placeholder="Пошук слова…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex flex-col gap-2">
          {words.map((w) => (
            <div key={w.id} className="card px-4 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{w.word}</span>
                  <SpeakerButton text={w.word} size="sm" label={`Прослухати слово: ${w.word}`} />
                </div>
                <span className="text-sm" style={{ color: "var(--ink-soft)" }}>
                  {w.translationUk}
                </span>
              </div>
            </div>
          ))}
          {words.length === 0 && (
            <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
              {query ? "Нічого не знайшлося." : "Словник поки порожній."}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
