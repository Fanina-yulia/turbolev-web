"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { base64ToUrl, floatTo16BitWav, pickMime } from "@/lib/audio-client";
import type { LessonReport } from "@/lib/lesson";
import type { Mode } from "@/lib/prompts";

type MicVADLike = {
  start: () => void;
  pause: () => void;
  destroy: () => void;
};

type Line = { role: "student" | "teacher"; text: string };

type Phase =
  | "idle"
  | "starting"
  | "live"
  | "thinking"
  | "finishing"
  | "constructor"
  | "writing"
  | "report"
  | "blocked"
  | "error";

type ConstructorItem = { index: number; uk: string; hintUk: string };
type DictationPromptItem = { index: number; difficulty: "easy" | "medium" | "hard" };
type WritingPromptInfo = { promptUk: string; promptEn: string; minWords: number };
type CheckFeedback = { correct: boolean; correctAnswer: string; explanationUk?: string };

export function VoiceSession({
  kind,
  mode = "free",
}: {
  kind: "lesson" | "diagnostics";
  mode?: Mode;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [subtitles, setSubtitles] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [holdRec, setHoldRec] = useState(false);
  const [vadReady, setVadReady] = useState(false);
  const [errorUk, setErrorUk] = useState("");
  const [notice, setNotice] = useState("");
  const [report, setReport] = useState<LessonReport | null>(null);
  const [finalScores, setFinalScores] = useState<{
    constructorScore: number;
    writingScore: number;
    passed: boolean;
  } | null>(null);
  const [diagLevel, setDiagLevel] = useState("");
  const [answered, setAnswered] = useState(0);
  const [explanation, setExplanation] = useState("");

  // --- Constructor block (Конструктор речень: uk -> en) ---
  const [constructorItems, setConstructorItems] = useState<ConstructorItem[]>([]);
  const [cIndex, setCIndex] = useState(0);
  const [cAnswer, setCAnswer] = useState("");
  const [cFeedback, setCFeedback] = useState<CheckFeedback | null>(null);
  const [cBusy, setCBusy] = useState(false);

  // --- Writing block (dictation + own sentence) ---
  const [dictationItems, setDictationItems] = useState<DictationPromptItem[]>([]);
  const [writingPromptInfo, setWritingPromptInfo] = useState<WritingPromptInfo | null>(null);
  const [dIndex, setDIndex] = useState(0);
  const [dStep, setDStep] = useState<"dictation" | "own">("dictation");
  const [dAnswer, setDAnswer] = useState("");
  const [dFeedback, setDFeedback] = useState<CheckFeedback | null>(null);
  const [dBusy, setDBusy] = useState(false);
  const [ownSentence, setOwnSentence] = useState("");
  const [submittingWriting, setSubmittingWriting] = useState(false);
  const dictationAudioRef = useRef<HTMLAudioElement | null>(null);

  const lessonIdRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const vadRef = useRef<MicVADLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const lastBlobRef = useRef<{ blob: Blob; mime: string } | null>(null);
  const lastAudioUrlRef = useRef<string | null>(null);
  const wrapUpRef = useRef(false);
  const busyRef = useRef(false);
  const pendingFinishRef = useRef(false);
  const finishFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const turnUrl = kind === "lesson" ? "/api/lesson/turn" : "/api/diagnostics";

  const playB64 = useCallback((b64: string) => {
    const url = base64ToUrl(b64);
    if (lastAudioUrlRef.current) URL.revokeObjectURL(lastAudioUrlRef.current);
    lastAudioUrlRef.current = url;
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = url;
    setSpeaking(true);
    audio.play().catch(() => setSpeaking(false));
  }, []);

  const stopSpeaking = useCallback(() => {
    audioRef.current?.pause();
    setSpeaking(false);
  }, []);

  const sendAudio = useCallback(
    async (blob: Blob, mime: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      lastBlobRef.current = { blob, mime };
      setPhase("thinking");
      setErrorUk("");
      try {
        const form = new FormData();
        if (kind === "lesson") form.set("lessonId", String(lessonIdRef.current ?? ""));
        form.set("audio", new File([blob], `speech.${mime.includes("mp4") ? "m4a" : mime.includes("wav") ? "wav" : "webm"}`, { type: mime }));
        const res = await fetch(turnUrl, { method: "POST", body: form });
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          setErrorUk(
            data.error === "upstream"
              ? "Щось пішло не так зі зв'язком. Натисни «Повторити»."
              : "Сталася помилка. Спробуй ще раз.",
          );
          setPhase("live");
          return;
        }
        if (data.empty) {
          setNotice(data.promptUk);
          setPhase("live");
          return;
        }
        setNotice("");
        lastBlobRef.current = null;
        if (kind === "lesson") {
          setLines((prev) => [
            ...prev,
            { role: "student", text: data.studentText },
            { role: "teacher", text: data.teacherText },
          ]);
          if (data.wrapUp) wrapUpRef.current = true;
        } else {
          setLines((prev) => [
            ...prev,
            { role: "student", text: data.studentText },
            { role: "teacher", text: data.questionText },
          ]);
          setAnswered(data.answered ?? 0);
        }
        playB64(data.audioB64);
        setPhase("live");
        if (kind === "lesson" && data.wrapUp) {
          // let the goodbye play out: finish when the audio ends (20s fallback)
          pendingFinishRef.current = true;
          finishFallbackRef.current = setTimeout(() => {
            if (pendingFinishRef.current) {
              pendingFinishRef.current = false;
              void finish();
            }
          }, 20000);
        }
      } catch {
        setErrorUk("Немає з'єднання. Перевір інтернет і натисни «Повторити».");
        setPhase("live");
      } finally {
        busyRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, turnUrl, playB64],
  );

  const startVad = useCallback(async () => {
    try {
      const { MicVAD } = await import("@ricky0123/vad-web");
      const vad = await MicVAD.new({
        onSpeechStart: () => {
          stopSpeaking();
          setListening(true);
        },
        onSpeechEnd: (audio: Float32Array) => {
          setListening(false);
          if (audio.length < 1600) return; // <0.1s of audio: ignore blips
          void sendAudio(floatTo16BitWav(audio, 16000), "audio/wav");
        },
      });
      vad.start();
      vadRef.current = vad as unknown as MicVADLike;
      setVadReady(true);
    } catch {
      setVadReady(false);
      setNotice("Авторозпізнавання мовлення недоступне — говори, утримуючи кнопку мікрофона.");
    }
  }, [sendAudio, stopSpeaking]);

  async function start() {
    setPhase("starting");
    setErrorUk("");
    try {
      // Ask for the microphone inside the tap handler (required on iOS), and keep
      // this one stream for push-to-talk: opening a new capture per press can mute
      // the earlier ones on iOS Safari.
      streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setPhase("idle");
      setErrorUk("Не вдалося увімкнути мікрофон. Дозволь доступ до мікрофона у браузері та спробуй знову.");
      return;
    }
    try {
      const res = await fetch(
        kind === "lesson" ? "/api/lesson/start" : "/api/diagnostics",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(kind === "lesson" ? { mode } : { phase: "start" }),
        },
      );
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await res.json();
      if (res.status === 402) {
        setNotice(data.message);
        setPhase("blocked");
        return;
      }
      if (!res.ok) {
        setErrorUk("Не вдалося почати урок. Спробуй ще раз за хвилину.");
        setPhase("idle");
        return;
      }
      if (kind === "diagnostics" && data.done) {
        window.location.href = "/";
        return;
      }
      if (kind === "lesson") {
        lessonIdRef.current = data.lessonId;
        setLines(
          data.resumed && data.history
            ? (data.history as Line[])
            : [{ role: "teacher", text: data.greetingText }],
        );
        if (data.resumed) setNotice("Продовжуємо сьогоднішній урок з того ж місця.");
      } else {
        setLines([{ role: "teacher", text: data.questionText }]);
        setAnswered(data.answered ?? 0);
      }
      if (data.greetingAudioB64) playB64(data.greetingAudioB64);
      else if (data.audioB64) playB64(data.audioB64);
      setPhase("live");
      void startVad();
    } catch {
      setErrorUk("Немає з'єднання. Перевір інтернет і спробуй ще раз.");
      setPhase("idle");
    }
  }

  async function finish() {
    vadRef.current?.pause();
    stopSpeaking();
    setPhase("finishing");
    try {
      const res = await fetch(
        kind === "lesson" ? "/api/lesson/finish" : "/api/diagnostics",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            kind === "lesson" ? { lessonId: lessonIdRef.current } : { phase: "finish" },
          ),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorUk("Не вдалося підбити підсумки. Натисни «Спробувати ще».");
        setPhase("live");
        return;
      }
      if (kind === "lesson") {
        setReport(data.report as LessonReport);
        if (data.nextPhase === "constructor") {
          setConstructorItems(data.constructorItems as ConstructorItem[]);
          setCIndex(0);
          setCAnswer("");
          setCFeedback(null);
          setPhase("constructor");
          return;
        }
        setFinalScores(null);
      } else {
        setDiagLevel(data.level as string);
      }
      setPhase("report");
    } catch {
      setErrorUk("Немає з'єднання. Натисни «Спробувати ще».");
      setPhase("live");
    }
  }

  async function constructorApi(body: Record<string, unknown>) {
    const res = await fetch("/api/lesson/constructor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lessonId: lessonIdRef.current, ...body }),
    });
    if (!res.ok) throw new Error("constructor_failed");
    return res.json();
  }

  async function checkConstructorAnswer() {
    if (!cAnswer.trim() || cBusy) return;
    setCBusy(true);
    setErrorUk("");
    try {
      const data = (await constructorApi({
        action: "check",
        index: cIndex,
        studentAnswer: cAnswer,
      })) as CheckFeedback;
      setCFeedback(data);
    } catch {
      setErrorUk("Немає з'єднання. Спробуй ще раз.");
    } finally {
      setCBusy(false);
    }
  }

  async function nextConstructorItem() {
    if (cIndex + 1 < constructorItems.length) {
      setCIndex((i) => i + 1);
      setCAnswer("");
      setCFeedback(null);
      return;
    }
    setCBusy(true);
    setErrorUk("");
    try {
      const data = await constructorApi({ action: "finish" });
      setDictationItems(data.dictationItems as DictationPromptItem[]);
      setWritingPromptInfo(data.writingPrompt as WritingPromptInfo);
      setDIndex(0);
      setDStep("dictation");
      setDAnswer("");
      setDFeedback(null);
      setOwnSentence("");
      setPhase("writing");
    } catch {
      setErrorUk("Немає з'єднання. Спробуй ще раз.");
    } finally {
      setCBusy(false);
    }
  }

  async function writingApi(body: Record<string, unknown>) {
    const res = await fetch("/api/lesson/writing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lessonId: lessonIdRef.current, ...body }),
    });
    if (!res.ok) throw new Error("writing_failed");
    return res.json();
  }

  async function playDictation(index: number) {
    setDBusy(true);
    setErrorUk("");
    try {
      const data = await writingApi({ action: "dictation-audio", index });
      const url = base64ToUrl(data.audioB64 as string);
      const audio = dictationAudioRef.current;
      if (audio) {
        audio.src = url;
        void audio.play();
      }
    } catch {
      setErrorUk("Не вдалося відтворити аудіо. Спробуй ще раз.");
    } finally {
      setDBusy(false);
    }
  }

  async function checkDictation() {
    if (!dAnswer.trim() || dBusy) return;
    setDBusy(true);
    setErrorUk("");
    try {
      const data = (await writingApi({
        action: "dictation-check",
        index: dIndex,
        studentAnswer: dAnswer,
      })) as CheckFeedback;
      setDFeedback(data);
    } catch {
      setErrorUk("Немає з'єднання. Спробуй ще раз.");
    } finally {
      setDBusy(false);
    }
  }

  function nextDictation() {
    if (dIndex + 1 < dictationItems.length) {
      setDIndex((i) => i + 1);
      setDAnswer("");
      setDFeedback(null);
      return;
    }
    setDStep("own");
  }

  async function submitOwnSentence() {
    if (submittingWriting) return;
    setSubmittingWriting(true);
    setErrorUk("");
    try {
      const data = await writingApi({ action: "submit", ownSentence });
      setReport(data.report as LessonReport);
      setFinalScores({
        constructorScore: data.constructorScore as number,
        writingScore: data.writingScore as number,
        passed: data.passed as boolean,
      });
      setPhase("report");
    } catch {
      setErrorUk("Немає з'єднання. Спробуй ще раз.");
    } finally {
      setSubmittingWriting(false);
    }
  }

  async function explainLast() {
    const lastTeacher = [...lines].reverse().find((l) => l.role === "teacher");
    if (!lastTeacher) return;
    setExplanation("…");
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: lastTeacher.text }),
      });
      const data = await res.json();
      setExplanation(res.ok ? data.explanationUk : "Не вдалося пояснити. Спробуй ще раз.");
    } catch {
      setExplanation("Не вдалося пояснити. Спробуй ще раз.");
    }
  }

  function replay() {
    const audio = audioRef.current;
    if (audio && lastAudioUrlRef.current) {
      audio.currentTime = 0;
      setSpeaking(true);
      audio.play().catch(() => setSpeaking(false));
    }
  }

  async function holdStart() {
    stopSpeaking();
    try {
      // Reuse the session's single microphone stream when it is still live.
      const existing = streamRef.current;
      const live = existing?.getTracks().some((t) => t.readyState === "live");
      const stream = live && existing
        ? existing
        : (streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true }));
      const shared = stream === existing && live;
      const mime = pickMime();
      const rec = new MediaRecorder(
        stream,
        MediaRecorder.isTypeSupported(mime) ? { mimeType: mime } : undefined,
      );
      chunksRef.current = [];
      rec.ondataavailable = (e) => chunksRef.current.push(e.data);
      rec.onstop = () => {
        if (!shared) {
          // only a stream we opened just for this press may be closed here
        }
        const type = rec.mimeType || mime;
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size > 2000) void sendAudio(blob, type);
      };
      rec.start();
      recorderRef.current = rec;
      setHoldRec(true);
    } catch {
      setErrorUk("Не вдалося увімкнути мікрофон.");
    }
  }

  function holdStop() {
    recorderRef.current?.stop();
    setHoldRec(false);
  }

  useEffect(() => {
    return () => {
      vadRef.current?.destroy();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      recorderRef.current?.stream?.getTracks().forEach((t) => t.stop());
      if (finishFallbackRef.current) clearTimeout(finishFallbackRef.current);
      if (lastAudioUrlRef.current) URL.revokeObjectURL(lastAudioUrlRef.current);
    };
  }, []);

  /* ---------- render ---------- */

  if (phase === "report" && kind === "diagnostics") {
    return (
      <div className="flex flex-col items-center gap-5 pt-8 text-center">
        <div className="text-5xl">🎉</div>
        <h2 className="text-2xl font-bold">Знайомство завершено!</h2>
        <p>
          Твій орієнтовний рівень: <b>{diagLevel}</b>
          <span className="block text-sm" style={{ color: "var(--ink-soft)" }}>
            (неофіційна тренувальна оцінка)
          </span>
        </p>
        <a href="/" className="btn px-8">
          До уроків
        </a>
      </div>
    );
  }

  if (phase === "constructor") {
    const item = constructorItems[cIndex];
    if (!item) return null;
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Конструктор речень</h2>
          <div className="text-sm" style={{ color: "var(--ink-soft)" }}>
            {cIndex + 1}/{constructorItems.length}
          </div>
        </div>
        <div className="card p-4 text-lg font-medium">{item.uk}</div>
        <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
          💡 {item.hintUk}
        </p>
        <input
          className="card px-3 py-3 text-base"
          placeholder="Напиши речення англійською…"
          value={cAnswer}
          onChange={(e) => setCAnswer(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void (cFeedback ? nextConstructorItem() : checkConstructorAnswer());
          }}
          disabled={cBusy || !!cFeedback}
        />
        {errorUk && (
          <p className="text-sm" style={{ color: "var(--warn)" }}>
            {errorUk}
          </p>
        )}
        {cFeedback && (
          <div className="card p-3 text-sm">
            <div style={{ color: cFeedback.correct ? "var(--ok)" : "var(--warn)" }}>
              {cFeedback.correct ? "✅ Правильно!" : "❌ Не зовсім."}
            </div>
            <div className="mt-1 font-medium">{cFeedback.correctAnswer}</div>
            {!cFeedback.correct && cFeedback.explanationUk && (
              <div className="mt-1" style={{ color: "var(--ink-soft)" }}>
                {cFeedback.explanationUk}
              </div>
            )}
          </div>
        )}
        {cFeedback ? (
          <button className="btn" onClick={() => void nextConstructorItem()} disabled={cBusy}>
            {cBusy ? "Хвилинку…" : cIndex + 1 < constructorItems.length ? "Далі" : "До письма →"}
          </button>
        ) : (
          <button className="btn" onClick={() => void checkConstructorAnswer()} disabled={cBusy}>
            Перевірити
          </button>
        )}
      </div>
    );
  }

  if (phase === "writing") {
    if (dStep === "dictation") {
      const item = dictationItems[dIndex];
      if (!item) return null;
      return (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">Письмо: диктант</h2>
            <div className="text-sm" style={{ color: "var(--ink-soft)" }}>
              {dIndex + 1}/{dictationItems.length}
            </div>
          </div>
          <p style={{ color: "var(--ink-soft)" }}>Прослухай речення і запиши його англійською.</p>
          <button className="btn-quiet btn" onClick={() => void playDictation(dIndex)} disabled={dBusy}>
            🔊 Відтворити
          </button>
          <audio ref={dictationAudioRef} />
          <input
            className="card px-3 py-3 text-base"
            placeholder="Що ти почула?"
            value={dAnswer}
            onChange={(e) => setDAnswer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (dFeedback ? nextDictation() : void checkDictation());
            }}
            disabled={dBusy || !!dFeedback}
          />
          {errorUk && (
            <p className="text-sm" style={{ color: "var(--warn)" }}>
              {errorUk}
            </p>
          )}
          {dFeedback && (
            <div className="card p-3 text-sm">
              <div style={{ color: dFeedback.correct ? "var(--ok)" : "var(--warn)" }}>
                {dFeedback.correct ? "✅ Правильно!" : "❌ Не зовсім."}
              </div>
              <div className="mt-1 font-medium">{dFeedback.correctAnswer}</div>
            </div>
          )}
          {dFeedback ? (
            <button className="btn" onClick={nextDictation}>
              {dIndex + 1 < dictationItems.length ? "Далі" : "До власного речення →"}
            </button>
          ) : (
            <button className="btn" onClick={() => void checkDictation()} disabled={dBusy}>
              Перевірити
            </button>
          )}
        </div>
      );
    }

    const wordCount = ownSentence.trim().split(/\s+/).filter(Boolean).length;
    const minWords = writingPromptInfo?.minWords ?? 0;
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Письмо: власне речення</h2>
        <div className="card p-4">{writingPromptInfo?.promptUk}</div>
        <p className="text-sm italic" style={{ color: "var(--ink-soft)" }}>
          {writingPromptInfo?.promptEn}
        </p>
        <textarea
          className="card px-3 py-3 text-base"
          rows={4}
          placeholder="Напиши свою відповідь англійською…"
          value={ownSentence}
          onChange={(e) => setOwnSentence(e.target.value)}
        />
        <div
          className="text-sm"
          style={{ color: wordCount >= minWords ? "var(--ok)" : "var(--ink-soft)" }}
        >
          {wordCount}/{minWords} слів
        </div>
        {errorUk && (
          <p className="text-sm" style={{ color: "var(--warn)" }}>
            {errorUk}
          </p>
        )}
        <button
          className="btn"
          onClick={() => void submitOwnSentence()}
          disabled={submittingWriting || wordCount < minWords}
        >
          {submittingWriting ? "Перевіряю…" : "Завершити урок"}
        </button>
      </div>
    );
  }

  if (phase === "report" && report) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">Підсумок уроку</h2>
        {finalScores && (
          <div className="card flex flex-col gap-2 p-4">
            <div className="text-lg font-semibold" style={{ color: finalScores.passed ? "var(--ok)" : "var(--warn)" }}>
              {finalScores.passed ? "🎉 Тему зараховано!" : "Тему ще варто повторити"}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
              <div>
                <div className="font-bold">{Math.round(finalScores.constructorScore * 100)}%</div>
                <div style={{ color: "var(--ink-soft)" }}>Конструктор</div>
              </div>
              <div>
                <div className="font-bold">{Math.round(finalScores.writingScore * 100)}%</div>
                <div style={{ color: "var(--ink-soft)" }}>Письмо</div>
              </div>
              <div>
                <div className="font-bold">{report.criteriaMet}</div>
                <div style={{ color: "var(--ink-soft)" }}>Розмова (крит.)</div>
              </div>
            </div>
          </div>
        )}
        <div className="card p-4">{report.summaryUk}</div>
        {report.mistakes.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">Помилки ({report.mistakes.length})</h3>
            {report.mistakes.map((m, i) => (
              <div key={i} className="card p-3 text-sm">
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
        )}
        {report.newWords.length > 0 && (
          <section className="card p-4 text-sm">
            <b>Нові слова:</b> {report.newWords.join(", ")}
            <div style={{ color: "var(--ink-soft)" }}>Вони вже чекають у твоєму словнику.</div>
          </section>
        )}
        <section className="card p-4 text-sm">
          <b>Наступного разу:</b> {report.nextFocusUk}
        </section>
        <a href="/" className="btn">
          На головну
        </a>
      </div>
    );
  }

  if (phase === "blocked") {
    return (
      <div className="flex flex-col items-center gap-4 pt-8 text-center">
        <div className="text-5xl">⏸️</div>
        <p>{notice}</p>
        <a href="/vocabulary" className="btn-quiet btn">
          Повторити слова
        </a>
      </div>
    );
  }

  if (phase === "idle" || phase === "starting") {
    return (
      <div className="flex flex-col items-center gap-5 pt-8 text-center">
        <div className="text-5xl">{kind === "lesson" ? "🎙️" : "👋"}</div>
        <h2 className="text-xl font-bold">
          {kind === "lesson" ? "Готова говорити англійською?" : "Знайомство з Emma"}
        </h2>
        <p style={{ color: "var(--ink-soft)" }}>
          {kind === "lesson"
            ? "Натисни кнопку — Emma привітається і почне розмову."
            : "Emma поставить кілька простих запитань, щоб зрозуміти твій рівень. Просто відповідай голосом."}
        </p>
        {errorUk && (
          <p className="text-sm" style={{ color: "var(--warn)" }}>
            {errorUk}
          </p>
        )}
        <button className="btn px-8 py-4 text-lg" onClick={start} disabled={phase === "starting"}>
          {phase === "starting" ? "Підключаю мікрофон…" : "Почати"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* status row */}
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium" style={{ color: "var(--ink-soft)" }}>
          {phase === "thinking"
            ? "Emma думає…"
            : speaking
              ? "Emma говорить — можеш перебити"
              : listening
                ? "Слухаю тебе…"
                : "Говори, коли готова"}
        </div>
        {kind === "diagnostics" && (
          <div className="text-sm" style={{ color: "var(--ink-soft)" }}>
            {answered}/7
          </div>
        )}
        <button
          type="button"
          className="text-sm font-medium"
          style={{ color: "var(--accent)" }}
          onClick={() => setSubtitles((s) => !s)}
        >
          {subtitles ? "Сховати субтитри" : "Субтитри"}
        </button>
      </div>

      {/* transcript */}
      {subtitles && (
        <div className="flex max-h-[45dvh] flex-col gap-2 overflow-y-auto">
          {lines.map((l, i) => (
            <div
              key={i}
              className="card max-w-[85%] px-3 py-2 text-sm"
              style={
                l.role === "teacher"
                  ? { alignSelf: "flex-start" }
                  : { alignSelf: "flex-end", background: "var(--accent-soft)" }
              }
            >
              {l.text}
            </div>
          ))}
        </div>
      )}

      {notice && (
        <p className="text-center text-sm" style={{ color: "var(--ink-soft)" }}>
          {notice}
        </p>
      )}
      {errorUk && (
        <div className="card flex items-center justify-between gap-3 p-3 text-sm">
          <span style={{ color: "var(--warn)" }}>{errorUk}</span>
          {lastBlobRef.current && (
            <button
              className="btn px-3 py-1.5 text-sm"
              onClick={() => {
                const saved = lastBlobRef.current;
                if (saved) void sendAudio(saved.blob, saved.mime);
              }}
            >
              Повторити
            </button>
          )}
        </div>
      )}
      {explanation && (
        <div className="card p-3 text-sm" style={{ background: "var(--surface-2)" }}>
          {explanation}
        </div>
      )}

      {/* mic area */}
      <div className="flex flex-col items-center gap-3 pt-2">
        <button
          type="button"
          onPointerDown={holdStart}
          onPointerUp={holdStop}
          onPointerLeave={() => holdRec && holdStop()}
          className={`btn h-24 w-24 rounded-full text-3xl ${holdRec || listening ? "recording" : ""}`}
          aria-label="Утримуй, щоб говорити"
        >
          🎙️
        </button>
        <div className="text-xs" style={{ color: "var(--ink-soft)" }}>
          {vadReady ? "Можна просто говорити, або утримуй кнопку" : "Утримуй кнопку і говори"}
        </div>
      </div>

      {/* controls */}
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-quiet btn text-sm" onClick={replay}>
          🔁 Повтори
        </button>
        <button className="btn-quiet btn text-sm" onClick={explainLast}>
          💬 Поясни
        </button>
        <button className="btn-danger btn text-sm" onClick={finish} disabled={phase === "finishing"}>
          {phase === "finishing"
            ? "Хвилинку…"
            : kind === "lesson"
              ? "Завершити"
              : "Завершити тест"}
        </button>
      </div>

      <audio
        ref={audioRef}
        onEnded={() => {
          setSpeaking(false);
          if (pendingFinishRef.current) {
            pendingFinishRef.current = false;
            if (finishFallbackRef.current) clearTimeout(finishFallbackRef.current);
            void finish();
          }
        }}
        onPause={() => setSpeaking(false)}
      />
    </div>
  );
}
