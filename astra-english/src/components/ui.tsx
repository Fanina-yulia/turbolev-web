import type { ReactNode } from "react";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`card p-4 ${className}`}>{children}</div>;
}

export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="card p-3 text-center">
      <div className="text-2xl font-bold leading-tight">{value}</div>
      <div className="text-sm" style={{ color: "var(--ink-soft)" }}>
        {label}
      </div>
    </div>
  );
}
