"use client";

import { useState } from "react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        const { role } = await res.json();
        window.location.href = role === "admin" ? "/admin" : "/";
      } else {
        setError("Пароль не підійшов. Спробуй ще раз.");
      }
    } catch {
      setError("Немає з'єднання. Перевір інтернет і спробуй ще раз.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <div className="text-5xl">🎧</div>
        <h1 className="mt-3 text-3xl font-bold">ASTRA English</h1>
        <p className="mt-1" style={{ color: "var(--ink-soft)" }}>
          Твоя особиста школа англійської
        </p>
      </div>
      <form onSubmit={submit} className="card flex flex-col gap-3 p-5">
        <label className="text-sm font-medium" htmlFor="password">
          Пароль
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Введи свій пароль"
          autoFocus
        />
        {error && (
          <p className="text-sm" style={{ color: "var(--warn)" }}>
            {error}
          </p>
        )}
        <button className="btn mt-1" disabled={busy || !password}>
          {busy ? "Заходжу…" : "Увійти"}
        </button>
      </form>
    </main>
  );
}
