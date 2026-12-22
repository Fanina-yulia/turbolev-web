"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ListeningPlayer } from "@/components/listening-player";

function PlayerInner() {
  const params = useSearchParams();
  const id = params.get("id");

  if (!id) {
    return (
      <div className="flex flex-col gap-4">
        <div className="card p-4">Юніт не вказано.</div>
        <Link href="/listening" className="btn btn-quiet self-start px-3 py-1.5 text-sm">
          ← До списку
        </Link>
      </div>
    );
  }

  return <ListeningPlayer unitId={id} />;
}

export default function ListeningPlayerPage() {
  return (
    <Suspense>
      <PlayerInner />
    </Suspense>
  );
}
