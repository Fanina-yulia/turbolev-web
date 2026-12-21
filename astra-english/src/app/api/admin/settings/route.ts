import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getConfig, setSetting } from "@/lib/config";

const UpdateSchema = z
  .object({
    caps: z
      .object({ dayUsd: z.number().positive().max(100), monthUsd: z.number().positive().max(1000) })
      .optional(),
    models: z
      .object({
        stt: z.string().min(1),
        chatFast: z.string().min(1),
        chatSmart: z.string().min(1),
        tts: z.string().min(1),
      })
      .optional(),
    voice: z
      .object({
        // Known gpt-4o-mini-tts voices only: a typo here would break every lesson.
        name: z.enum([
          "alloy",
          "ash",
          "ballad",
          "coral",
          "echo",
          "fable",
          "marin",
          "cedar",
          "nova",
          "onyx",
          "sage",
          "shimmer",
          "verse",
        ]),
        speed: z.number().min(0.5).max(1.5),
      })
      .optional(),
    dailyMinutes: z.number().int().min(10).max(240).optional(),
  })
  .strict();

export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req, "admin");
  if (session instanceof Response) return session;
  return Response.json(await getConfig());
}

export async function PUT(req: Request): Promise<Response> {
  const session = await requireRole(req, "admin");
  if (session instanceof Response) return session;

  let parsed: z.infer<typeof UpdateSchema>;
  try {
    parsed = UpdateSchema.parse(await req.json());
  } catch {
    return Response.json({ error: "invalid_settings" }, { status: 400 });
  }

  for (const [key, value] of Object.entries(parsed)) {
    if (value !== undefined) await setSetting(key, value);
  }
  return Response.json(await getConfig());
}
