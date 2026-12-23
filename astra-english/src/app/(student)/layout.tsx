import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV = [
  { href: "/", label: "Урок", icon: "🎙️" },
  { href: "/plan", label: "План", icon: "🗺️" },
  { href: "/listening", label: "Аудіювання", icon: "🎧" },
  { href: "/vocabulary", label: "Словник", icon: "📒" },
  { href: "/mistakes", label: "Помилки", icon: "✏️" },
  { href: "/progress", label: "Прогрес", icon: "📈" },
];

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      <header className="flex items-center justify-between px-5 pb-1 pt-4">
        <Link href="/" className="text-lg font-bold">
          ASTRA English
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex-1 px-5 pb-28 pt-2">{children}</main>
      <nav
        className="fixed inset-x-0 bottom-0 z-10"
        style={{ background: "var(--surface)", borderTop: "1px solid var(--line)" }}
      >
        <div className="mx-auto flex w-full max-w-md items-stretch justify-around pb-[env(safe-area-inset-bottom)]">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-medium"
              style={{ color: "var(--ink-soft)" }}
            >
              <span className="text-xl leading-none">{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
