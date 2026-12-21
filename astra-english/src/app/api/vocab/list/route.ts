import { asc, ilike } from "drizzle-orm";
import { getDb } from "@/db";
import { vocabulary } from "@/db/schema";
import { requireRole } from "@/lib/auth";

export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  const db = await getDb();
  const rows = await (q
    ? db.select().from(vocabulary).where(ilike(vocabulary.word, `%${q}%`))
    : db.select().from(vocabulary)
  ).orderBy(asc(vocabulary.word));

  return Response.json({
    words: rows.map((w) => ({
      id: w.id,
      word: w.word,
      translationUk: w.translationUk,
      exampleEn: w.exampleEn,
      ipa: w.ipa,
    })),
  });
}
