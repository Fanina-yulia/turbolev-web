import Link from "next/link";
import { getDb } from "@/db";
import { learnerProfile, lessons, vocabulary } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { Stat } from "@/components/ui";
import { StartLesson } from "@/components/start-lesson";
import { getCurrentUnit } from "@/lib/lesson-service";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const db = await getDb();
  const profiles = await db
    .select()
    .from(learnerProfile)
    .orderBy(desc(learnerProfile.id))
    .limit(1);
  const profile = profiles[0] ?? null;

  if (!profile) {
    return (
      <div className="flex flex-col items-center gap-6 pt-10 text-center">
        <div className="text-6xl">👋</div>
        <h1 className="text-2xl font-bold">Привіт! Я Emma</h1>
        <p style={{ color: "var(--ink-soft)" }}>
          Я твоя вчителька англійської. Спершу трохи поговорімо, щоб я зрозуміла
          твій рівень — це займе хвилин п&apos;ять.
        </p>
        <Link href="/diagnostics" className="btn px-8 py-4 text-lg">
          Пройти знайомство з Emma
        </Link>
      </div>
    );
  }

  const lessonCount = (
    await db.select({ id: lessons.id }).from(lessons).where(eq(lessons.status, "finished"))
  ).length;
  const wordCount = (await db.select({ id: vocabulary.id }).from(vocabulary)).length;
  const unit = await getCurrentUnit();

  return (
    <div className="flex flex-col gap-6">
      <section className="grid grid-cols-3 gap-2">
        <Stat value={profile.level} label="рівень*" />
        <Stat value={lessonCount} label="уроків" />
        <Stat value={wordCount} label="слів" />
      </section>

      <section className="card p-4">
        <div className="text-sm" style={{ color: "var(--ink-soft)" }}>
          Сьогоднішня тема
        </div>
        <div className="mt-0.5 text-lg font-semibold">
          {unit.titleUk} · {unit.title}
        </div>
      </section>

      <StartLesson />

      <p className="text-center text-xs" style={{ color: "var(--ink-soft)" }}>
        *Рівень — неофіційна тренувальна оцінка
      </p>
    </div>
  );
}
