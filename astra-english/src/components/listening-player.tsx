"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { api } from "@/lib/client";
import { checkAgainstVariants } from "@/lib/lesson";
import type { ListeningExercise, ListeningUnit } from "@/lib/curriculum-listening";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;
/** Baseline reading pace at 1x, in words per second (roughly natural speech). */
const BASE_WORDS_PER_SECOND = 2.2;
const MIN_LINE_MS = 900;

type Phase = "script" | "exercises" | "summary";

/**
 * Listening Academy player — Q16 of "Черга автоматизації". Real generated
 * audio is Q17; until then, the transcript stays visible and "playback" is a
 * timed, speed-adjustable read-along highlight, so the speed/replay controls
 * already do something useful and only need an `<audio>` element wired in
 * underneath once real TTS audio exists.
 */
export function ListeningPlayer({ unitId }: { unitId: string }) {
  const [unit, setUnit] = useState<ListeningUnit | null>(null);
  const [error, setError] = useState(false);
  const [phase, setPhase] = useState<Phase>("script");

  useEffect(() => {
    setUnit(null);
    setError(false);
    setPhase("script");
    api<{ unit: ListeningUnit }>(`/api/listening?id=${encodeURIComponent(unitId)}`)
      .then((d) => setUnit(d.unit))
      .catch(() => setError(true));
  }, [unitId]);

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <div className="card p-4">Не вдалося завантажити цей юніт.</div>
        <Link href="/listening" className="btn btn-quiet self-start px-3 py-1.5 text-sm">
          ← До списку
        </Link>
      </div>
    );
  }

  if (!unit) {
    return <div className="card p-4">Завантажую…</div>;
  }

  if (phase === "script") {
    return <ScriptView unit={unit} onDone={() => setPhase("exercises")} />;
  }
  if (phase === "exercises") {
    return <ExercisesView unit={unit} onDone={() => setPhase("summary")} />;
  }
  return <SummaryView unit={unit} onRestart={() => setPhase("script")} />;
}

function ScriptView({ unit, onDone }: { unit: ListeningUnit; onDone: () => void }) {
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [playing, setPlaying] = useState(false);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const speakerName = (id: string) =>
    unit.audioScript.speakers.find((s) => s.id === id)?.nameUk ?? id;

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const advance = (index: number, currentSpeed: number) => {
    if (index >= unit.audioScript.lines.length) {
      setPlaying(false);
      setActiveLine(null);
      return;
    }
    setActiveLine(index);
    const words = unit.audioScript.lines[index].en.trim().split(/\s+/).length;
    const ms = Math.max(MIN_LINE_MS, (words / (BASE_WORDS_PER_SECOND * currentSpeed)) * 1000);
    timerRef.current = setTimeout(() => advance(index + 1, currentSpeed), ms);
  };

  const play = () => {
    clearTimer();
    setPlaying(true);
    advance(0, speed);
  };

  const pause = () => {
    clearTimer();
    setPlaying(false);
  };

  const replay = () => {
    clearTimer();
    setActiveLine(null);
    setPlaying(true);
    advance(0, speed);
  };

  useEffect(() => clearTimer, []);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{unit.titleUk}</h1>
          <p className="text-sm italic" style={{ color: "var(--ink-soft)" }}>
            {unit.title}
          </p>
        </div>
        <span
          className="whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold"
          style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
        >
          {unit.level}
        </span>
      </div>

      <div className="card flex flex-col gap-3 p-4">
        {unit.audioScript.lines.map((line, i) => (
          <p
            key={i}
            className="rounded-lg px-2 py-1 text-sm leading-relaxed transition-colors"
            style={activeLine === i ? { background: "var(--accent-soft)" } : undefined}
          >
            {unit.audioScript.kind === "dialogue" && (
              <span className="mr-1 font-semibold">{speakerName(line.speakerId)}:</span>
            )}
            {line.en}
          </p>
        ))}
      </div>

      <div className="card flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-2">
            {!playing ? (
              <button type="button" className="btn px-4 py-2 text-sm" onClick={play}>
                ▶️ Відтворити
              </button>
            ) : (
              <button type="button" className="btn btn-quiet px-4 py-2 text-sm" onClick={pause}>
                ⏸ Пауза
              </button>
            )}
            <button type="button" className="btn btn-quiet px-3 py-2 text-sm" onClick={replay}>
              🔁 Спочатку
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium" style={{ color: "var(--ink-soft)" }}>
            Швидкість: {speed}×
          </label>
          <div className="flex gap-1">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${s === speed ? "" : "btn-quiet"}`}
                style={s === speed ? { background: "var(--accent)", color: "var(--accent-ink)" } : undefined}
                onClick={() => setSpeed(s)}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>

      <button type="button" className="btn px-4 py-3" onClick={onDone}>
        До вправ →
      </button>
    </div>
  );
}

type GradedResult = { correct: boolean } | null;

function ExercisesView({ unit, onDone }: { unit: ListeningUnit; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<GradedResult[]>(() => unit.exercises.map(() => null));

  const exercise = unit.exercises[index];
  const isLast = index === unit.exercises.length - 1;

  const recordAndNext = (correct: boolean | null) => {
    setResults((prev) => {
      const next = [...prev];
      next[index] = correct === null ? null : { correct };
      return next;
    });
  };

  const goNext = () => {
    if (isLast) {
      onDone();
    } else {
      setIndex((i) => i + 1);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold">Вправи</h1>
        <span className="text-sm" style={{ color: "var(--ink-soft)" }}>
          {index + 1} / {unit.exercises.length}
        </span>
      </div>
      <ExerciseCard
        key={index}
        exercise={exercise}
        onGraded={recordAndNext}
        onNext={goNext}
        isLast={isLast}
      />
      <ResultsBanner results={results} />
    </div>
  );
}

function ResultsBanner({ results }: { results: GradedResult[] }) {
  const graded = results.filter((r): r is { correct: boolean } => r !== null);
  if (graded.length === 0) return null;
  const correct = graded.filter((r) => r.correct).length;
  return (
    <div className="text-center text-xs" style={{ color: "var(--ink-soft)" }}>
      Правильно поки що: {correct} / {graded.length}
    </div>
  );
}

function ExerciseCard({
  exercise,
  onGraded,
  onNext,
  isLast,
}: {
  exercise: ListeningExercise;
  onGraded: (correct: boolean | null) => void;
  onNext: () => void;
  isLast: boolean;
}) {
  const [checked, setChecked] = useState(false);

  const nextLabel = isLast ? "Підсумок →" : "Далі →";

  if (exercise.type === "multiple-choice") {
    return (
      <MultipleChoiceCard
        exercise={exercise}
        checked={checked}
        onCheck={(correct) => {
          setChecked(true);
          onGraded(correct);
        }}
        onNext={onNext}
        nextLabel={nextLabel}
      />
    );
  }
  if (exercise.type === "gap-filling") {
    return (
      <GapFillingCard
        exercise={exercise}
        checked={checked}
        onCheck={(correct) => {
          setChecked(true);
          onGraded(correct);
        }}
        onNext={onNext}
        nextLabel={nextLabel}
      />
    );
  }
  if (exercise.type === "dictation") {
    return (
      <DictationCard
        exercise={exercise}
        checked={checked}
        onCheck={(correct) => {
          setChecked(true);
          onGraded(correct);
        }}
        onNext={onNext}
        nextLabel={nextLabel}
      />
    );
  }
  if (exercise.type === "true-false") {
    return (
      <TrueFalseCard
        exercise={exercise}
        checked={checked}
        onCheck={(correct) => {
          setChecked(true);
          onGraded(correct);
        }}
        onNext={onNext}
        nextLabel={nextLabel}
      />
    );
  }
  return (
    <RetellingCard
      exercise={exercise}
      checked={checked}
      onCheck={() => {
        setChecked(true);
        onGraded(null);
      }}
      onNext={onNext}
      nextLabel={nextLabel}
    />
  );
}

function Feedback({ correct }: { correct: boolean }) {
  return (
    <div className="font-semibold" style={{ color: correct ? "var(--ok)" : "var(--warn)" }}>
      {correct ? "✅ Правильно!" : "❌ Не зовсім."}
    </div>
  );
}

function MultipleChoiceCard({
  exercise,
  checked,
  onCheck,
  onNext,
  nextLabel,
}: {
  exercise: Extract<ListeningExercise, { type: "multiple-choice" }>;
  checked: boolean;
  onCheck: (correct: boolean) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="text-xs font-semibold uppercase" style={{ color: "var(--ink-soft)" }}>
        Питання
      </div>
      <p className="font-medium">{exercise.questionUk}</p>
      <div className="flex flex-col gap-2">
        {exercise.options.map((opt, i) => {
          const isPicked = picked === i;
          const isCorrectOpt = i === exercise.correctIndex;
          let style: CSSProperties | undefined;
          if (checked && isCorrectOpt) style = { borderColor: "var(--ok)", background: "var(--accent-soft)" };
          else if (checked && isPicked && !isCorrectOpt) style = { borderColor: "var(--warn)" };
          return (
            <button
              key={i}
              type="button"
              disabled={checked}
              onClick={() => {
                setPicked(i);
                onCheck(i === exercise.correctIndex);
              }}
              className="card px-3 py-2 text-left text-sm"
              style={style}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {checked && (
        <>
          <Feedback correct={picked === exercise.correctIndex} />
          <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
            {exercise.explanationUk}
          </p>
          <button type="button" className="btn px-4 py-2" onClick={onNext}>
            {nextLabel}
          </button>
        </>
      )}
    </div>
  );
}

function GapFillingCard({
  exercise,
  checked,
  onCheck,
  onNext,
  nextLabel,
}: {
  exercise: Extract<ListeningExercise, { type: "gap-filling" }>;
  checked: boolean;
  onCheck: (correct: boolean) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const [values, setValues] = useState<string[]>(() => exercise.gaps.map(() => ""));
  const [gapCorrect, setGapCorrect] = useState<boolean[]>([]);

  const parts = exercise.textWithGaps.split("___");

  const check = () => {
    const correctness = exercise.gaps.map((g, i) => checkAgainstVariants(values[i] ?? "", g.answers));
    setGapCorrect(correctness);
    onCheck(correctness.every(Boolean));
  };

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="text-xs font-semibold uppercase" style={{ color: "var(--ink-soft)" }}>
        Заповни пропуски
      </div>
      <p className="flex flex-wrap items-center gap-1 text-sm leading-loose">
        {parts.map((part, i) => (
          <span key={i} className="flex items-center gap-1">
            {part}
            {i < exercise.gaps.length && (
              <input
                type="text"
                disabled={checked}
                value={values[i] ?? ""}
                onChange={(e) =>
                  setValues((prev) => {
                    const next = [...prev];
                    next[i] = e.target.value;
                    return next;
                  })
                }
                className="w-24"
                style={{
                  borderBottom: "2px solid",
                  borderColor: checked
                    ? gapCorrect[i]
                      ? "var(--ok)"
                      : "var(--warn)"
                    : "var(--line)",
                  background: "transparent",
                  padding: "0 0.25rem",
                }}
              />
            )}
          </span>
        ))}
      </p>
      {!checked && (
        <div className="flex flex-col gap-1">
          {exercise.gaps.map((g, i) => (
            <p key={i} className="text-xs" style={{ color: "var(--ink-soft)" }}>
              Підказка {i + 1}: {g.hintUk}
            </p>
          ))}
        </div>
      )}
      {checked && (
        <div className="flex flex-col gap-1">
          {exercise.gaps.map((g, i) => (
            <p key={i} className="text-xs" style={{ color: "var(--ink-soft)" }}>
              Правильна відповідь {i + 1}: <span className="font-semibold">{g.answers[0]}</span>
            </p>
          ))}
        </div>
      )}
      {!checked ? (
        <button type="button" className="btn px-4 py-2" onClick={check}>
          Перевірити
        </button>
      ) : (
        <>
          <Feedback correct={gapCorrect.every(Boolean)} />
          <button type="button" className="btn px-4 py-2" onClick={onNext}>
            {nextLabel}
          </button>
        </>
      )}
    </div>
  );
}

function DictationCard({
  exercise,
  checked,
  onCheck,
  onNext,
  nextLabel,
}: {
  exercise: Extract<ListeningExercise, { type: "dictation" }>;
  checked: boolean;
  onCheck: (correct: boolean) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const [value, setValue] = useState("");
  const [correct, setCorrect] = useState(false);

  const check = () => {
    const ok = checkAgainstVariants(value, [exercise.en]);
    setCorrect(ok);
    onCheck(ok);
  };

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="text-xs font-semibold uppercase" style={{ color: "var(--ink-soft)" }}>
        Диктант
      </div>
      <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
        Передивись діалог/монолог вище й надрукуй це речення з нього англійською.
      </p>
      <input
        type="text"
        disabled={checked}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Введи речення англійською…"
      />
      {checked && (
        <>
          <Feedback correct={correct} />
          <p className="text-sm">
            Правильно: <span className="font-semibold">{exercise.en}</span>
          </p>
          <button type="button" className="btn px-4 py-2" onClick={onNext}>
            {nextLabel}
          </button>
        </>
      )}
      {!checked && (
        <button type="button" className="btn px-4 py-2" onClick={check} disabled={!value.trim()}>
          Перевірити
        </button>
      )}
    </div>
  );
}

function TrueFalseCard({
  exercise,
  checked,
  onCheck,
  onNext,
  nextLabel,
}: {
  exercise: Extract<ListeningExercise, { type: "true-false" }>;
  checked: boolean;
  onCheck: (correct: boolean) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const [picked, setPicked] = useState<boolean | null>(null);

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="text-xs font-semibold uppercase" style={{ color: "var(--ink-soft)" }}>
        Правда чи неправда?
      </div>
      <p className="font-medium">{exercise.statementUk}</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={checked}
          className="btn flex-1 px-3 py-2 text-sm"
          style={
            checked
              ? exercise.answer === true
                ? { background: "var(--ok)" }
                : picked === true
                  ? { background: "var(--warn)" }
                  : undefined
              : undefined
          }
          onClick={() => {
            setPicked(true);
            onCheck(exercise.answer === true);
          }}
        >
          Правда
        </button>
        <button
          type="button"
          disabled={checked}
          className="btn flex-1 px-3 py-2 text-sm"
          style={
            checked
              ? exercise.answer === false
                ? { background: "var(--ok)" }
                : picked === false
                  ? { background: "var(--warn)" }
                  : undefined
              : undefined
          }
          onClick={() => {
            setPicked(false);
            onCheck(exercise.answer === false);
          }}
        >
          Неправда
        </button>
      </div>
      {checked && (
        <>
          <Feedback correct={picked === exercise.answer} />
          <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
            {exercise.explanationUk}
          </p>
          <button type="button" className="btn px-4 py-2" onClick={onNext}>
            {nextLabel}
          </button>
        </>
      )}
    </div>
  );
}

function RetellingCard({
  exercise,
  checked,
  onCheck,
  onNext,
  nextLabel,
}: {
  exercise: Extract<ListeningExercise, { type: "retelling" }>;
  checked: boolean;
  onCheck: () => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const [value, setValue] = useState("");

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="text-xs font-semibold uppercase" style={{ color: "var(--ink-soft)" }}>
        Переказ
      </div>
      <p className="font-medium">{exercise.promptUk}</p>
      <textarea
        className="card px-3 py-3 text-sm"
        rows={4}
        placeholder="Напиши переказ англійською (або українською, якщо ще важко)…"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={checked}
      />
      {!checked ? (
        <button type="button" className="btn btn-quiet px-4 py-2" onClick={onCheck}>
          Показати, що варто було згадати
        </button>
      ) : (
        <>
          <p className="text-sm font-semibold" style={{ color: "var(--ink-soft)" }}>
            Хороший переказ згадує:
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {exercise.keyPointsUk.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
          <p className="text-xs" style={{ color: "var(--ink-soft)" }}>
            Переказ не оцінюється автоматично — порівняй сам(а) зі своїм текстом.
          </p>
          <button type="button" className="btn px-4 py-2" onClick={onNext}>
            {nextLabel}
          </button>
        </>
      )}
    </div>
  );
}

function SummaryView({ unit, onRestart }: { unit: ListeningUnit; onRestart: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Юніт завершено 🎉</h1>
      <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
        {unit.titleUk} · {unit.title}
      </p>
      <div className="card flex flex-col gap-2 p-4">
        <p className="text-sm">
          Можеш переслухати ще раз або повернутись до списку й обрати інший юніт — цей
          розділ не пов'язаний з основним прогресом уроків, тож порядок не має значення.
        </p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn btn-quiet flex-1 px-4 py-3" onClick={onRestart}>
          🔁 Ще раз
        </button>
        <Link href="/listening" className="btn flex-1 px-4 py-3 text-center">
          До списку
        </Link>
      </div>
    </div>
  );
}
