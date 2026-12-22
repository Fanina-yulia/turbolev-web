import { describe, expect, it } from "vitest";
import {
  getListeningUnit,
  getListeningUnits,
  ListeningUnitSchema,
} from "@/lib/curriculum-listening";

/**
 * Listening Academy schema guardrails (Q12-Q15 of "Черга автоматизації").
 *
 * Q12 added a prep-only schema plus one example A2 unit (la2-01) as a format
 * reference. Q13 added 5 more full A2 units (la2-02..la2-06) per that schema,
 * so there are now 6 full A2 listening units in total. Q14 added 5 full B1
 * units (lb1-01..lb1-05), longer than A2 (8-14 dialogue lines, 120-180 word
 * monologues). Q15 added 5 full B2 units (lb2-01..lb2-05, 10-16 dialogue
 * lines / 150-220 word monologues) and 5 full C1 units (lc1-01..lc1-05,
 * "news/discussion" style per the design doc: 14-18 dialogue lines / 200-280
 * word monologues). The player UI is Q16, real TTS audio is Q17.
 */
describe("listening academy schema (Q12-Q15)", () => {
  it("parses listening-units.json without throwing, and finds the example unit", () => {
    const units = getListeningUnits();
    expect(units.length).toBeGreaterThanOrEqual(1);
    expect(units.some((u) => u.id === "la2-01")).toBe(true);
  });

  it("has exactly 6 full A2 listening units (la2-01 example + la2-02..la2-06 from Q13)", () => {
    const a2 = getListeningUnits().filter((u) => u.level === "A2");
    expect(a2).toHaveLength(6);
    const ids = a2.map((u) => u.id).sort();
    expect(ids).toEqual(["la2-01", "la2-02", "la2-03", "la2-04", "la2-05", "la2-06"]);
    for (const u of a2) {
      expect(u.status, `${u.id} status`).toBe("full");
      expect(u.topic.length, `${u.id} topic`).toBeGreaterThan(0);
    }
  });

  it("every A2 dialogue has 4-10 lines (4-6 for the Q12 example, 6-10 for Q13 content), each line referencing a declared speaker", () => {
    const a2 = getListeningUnits().filter((u) => u.level === "A2");
    for (const u of a2) {
      if (u.audioScript.kind !== "dialogue") continue;
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeGreaterThanOrEqual(4);
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeLessThanOrEqual(10);
      const speakerIds = new Set(u.audioScript.speakers.map((s) => s.id));
      for (const line of u.audioScript.lines) {
        expect(speakerIds.has(line.speakerId), `${u.id}: unknown speakerId ${line.speakerId}`).toBe(true);
      }
    }
  });

  it("every A2 monologue has roughly 80-120 words, from a single declared speaker", () => {
    const a2 = getListeningUnits().filter((u) => u.level === "A2");
    const monologues = a2.filter((u) => u.audioScript.kind === "monologue");
    expect(monologues.length, "at least one monologue unit (Q13 asked for a dialogue/monologue mix)").toBeGreaterThan(0);
    for (const u of monologues) {
      expect(u.audioScript.speakers, `${u.id} speaker count`).toHaveLength(1);
      const wordCount = u.audioScript.lines
        .map((l) => l.en.trim().split(/\s+/).length)
        .reduce((a, b) => a + b, 0);
      expect(wordCount, `${u.id} word count`).toBeGreaterThanOrEqual(80);
      expect(wordCount, `${u.id} word count`).toBeLessThanOrEqual(120);
    }
  });

  it("every A2 unit has exactly one exercise of each of the 5 required types", () => {
    const a2 = getListeningUnits().filter((u) => u.level === "A2");
    for (const u of a2) {
      const types = u.exercises.map((e) => e.type).sort();
      expect(types, u.id).toEqual(["dictation", "gap-filling", "multiple-choice", "retelling", "true-false"]);
    }
  });

  it("every A2 multiple-choice correctIndex points at a real option", () => {
    const a2 = getListeningUnits().filter((u) => u.level === "A2");
    for (const u of a2) {
      const mc = u.exercises.find((e) => e.type === "multiple-choice");
      expect(mc, `${u.id} has a multiple-choice exercise`).toBeDefined();
      if (mc?.type === "multiple-choice") {
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeGreaterThanOrEqual(0);
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeLessThan(mc.options.length);
      }
    }
  });

  it("every A2 gap-filling exercise has at least one gap, each with a non-empty answer", () => {
    const a2 = getListeningUnits().filter((u) => u.level === "A2");
    for (const u of a2) {
      const gap = u.exercises.find((e) => e.type === "gap-filling");
      expect(gap, `${u.id} has a gap-filling exercise`).toBeDefined();
      if (gap?.type === "gap-filling") {
        expect(gap.gaps.length, `${u.id} gap count`).toBeGreaterThan(0);
        for (const g of gap.gaps) {
          expect(g.answers.length, `${u.id} gap answers`).toBeGreaterThan(0);
          expect(g.answers[0].trim().length, `${u.id} gap answer text`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("has exactly 5 full B1 listening units (lb1-01..lb1-05 from Q14)", () => {
    const b1 = getListeningUnits().filter((u) => u.level === "B1");
    expect(b1).toHaveLength(5);
    const ids = b1.map((u) => u.id).sort();
    expect(ids).toEqual(["lb1-01", "lb1-02", "lb1-03", "lb1-04", "lb1-05"]);
    for (const u of b1) {
      expect(u.status, `${u.id} status`).toBe("full");
      expect(u.topic.length, `${u.id} topic`).toBeGreaterThan(0);
    }
  });

  it("every B1 dialogue has 8-14 lines (longer than A2), each line referencing a declared speaker", () => {
    const b1 = getListeningUnits().filter((u) => u.level === "B1");
    for (const u of b1) {
      if (u.audioScript.kind !== "dialogue") continue;
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeGreaterThanOrEqual(8);
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeLessThanOrEqual(14);
      const speakerIds = new Set(u.audioScript.speakers.map((s) => s.id));
      for (const line of u.audioScript.lines) {
        expect(speakerIds.has(line.speakerId), `${u.id}: unknown speakerId ${line.speakerId}`).toBe(true);
      }
    }
  });

  it("every B1 monologue has roughly 120-180 words, from a single declared speaker", () => {
    const b1 = getListeningUnits().filter((u) => u.level === "B1");
    const monologues = b1.filter((u) => u.audioScript.kind === "monologue");
    expect(monologues.length, "at least one monologue unit (Q14 asked for a dialogue/monologue mix)").toBeGreaterThan(0);
    for (const u of monologues) {
      expect(u.audioScript.speakers, `${u.id} speaker count`).toHaveLength(1);
      const wordCount = u.audioScript.lines
        .map((l) => l.en.trim().split(/\s+/).length)
        .reduce((a, b) => a + b, 0);
      expect(wordCount, `${u.id} word count`).toBeGreaterThanOrEqual(120);
      expect(wordCount, `${u.id} word count`).toBeLessThanOrEqual(180);
    }
  });

  it("every B1 unit has exactly one exercise of each of the 5 required types", () => {
    const b1 = getListeningUnits().filter((u) => u.level === "B1");
    for (const u of b1) {
      const types = u.exercises.map((e) => e.type).sort();
      expect(types, u.id).toEqual(["dictation", "gap-filling", "multiple-choice", "retelling", "true-false"]);
    }
  });

  it("every B1 multiple-choice correctIndex points at a real option", () => {
    const b1 = getListeningUnits().filter((u) => u.level === "B1");
    for (const u of b1) {
      const mc = u.exercises.find((e) => e.type === "multiple-choice");
      expect(mc, `${u.id} has a multiple-choice exercise`).toBeDefined();
      if (mc?.type === "multiple-choice") {
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeGreaterThanOrEqual(0);
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeLessThan(mc.options.length);
      }
    }
  });

  it("every B1 gap-filling exercise has at least one gap, each with a non-empty answer", () => {
    const b1 = getListeningUnits().filter((u) => u.level === "B1");
    for (const u of b1) {
      const gap = u.exercises.find((e) => e.type === "gap-filling");
      expect(gap, `${u.id} has a gap-filling exercise`).toBeDefined();
      if (gap?.type === "gap-filling") {
        expect(gap.gaps.length, `${u.id} gap count`).toBeGreaterThan(0);
        for (const g of gap.gaps) {
          expect(g.answers.length, `${u.id} gap answers`).toBeGreaterThan(0);
          expect(g.answers[0].trim().length, `${u.id} gap answer text`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("has exactly 5 full B2 listening units (lb2-01..lb2-05 from Q15)", () => {
    const b2 = getListeningUnits().filter((u) => u.level === "B2");
    expect(b2).toHaveLength(5);
    const ids = b2.map((u) => u.id).sort();
    expect(ids).toEqual(["lb2-01", "lb2-02", "lb2-03", "lb2-04", "lb2-05"]);
    for (const u of b2) {
      expect(u.status, `${u.id} status`).toBe("full");
      expect(u.topic.length, `${u.id} topic`).toBeGreaterThan(0);
    }
  });

  it("every B2 dialogue has 10-16 lines (longer/more complex than B1), each line referencing a declared speaker", () => {
    const b2 = getListeningUnits().filter((u) => u.level === "B2");
    for (const u of b2) {
      if (u.audioScript.kind !== "dialogue") continue;
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeGreaterThanOrEqual(10);
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeLessThanOrEqual(16);
      const speakerIds = new Set(u.audioScript.speakers.map((s) => s.id));
      for (const line of u.audioScript.lines) {
        expect(speakerIds.has(line.speakerId), `${u.id}: unknown speakerId ${line.speakerId}`).toBe(true);
      }
    }
  });

  it("every B2 monologue has roughly 150-220 words, from a single declared speaker", () => {
    const b2 = getListeningUnits().filter((u) => u.level === "B2");
    const monologues = b2.filter((u) => u.audioScript.kind === "monologue");
    expect(monologues.length, "at least one monologue unit").toBeGreaterThan(0);
    for (const u of monologues) {
      expect(u.audioScript.speakers, `${u.id} speaker count`).toHaveLength(1);
      const wordCount = u.audioScript.lines
        .map((l) => l.en.trim().split(/\s+/).length)
        .reduce((a, b) => a + b, 0);
      expect(wordCount, `${u.id} word count`).toBeGreaterThanOrEqual(150);
      expect(wordCount, `${u.id} word count`).toBeLessThanOrEqual(220);
    }
  });

  it("every B2 unit has exactly one exercise of each of the 5 required types, with valid MC/gap data", () => {
    const b2 = getListeningUnits().filter((u) => u.level === "B2");
    for (const u of b2) {
      const types = u.exercises.map((e) => e.type).sort();
      expect(types, u.id).toEqual(["dictation", "gap-filling", "multiple-choice", "retelling", "true-false"]);
      const mc = u.exercises.find((e) => e.type === "multiple-choice");
      if (mc?.type === "multiple-choice") {
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeGreaterThanOrEqual(0);
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeLessThan(mc.options.length);
      }
      const gap = u.exercises.find((e) => e.type === "gap-filling");
      if (gap?.type === "gap-filling") {
        expect(gap.gaps.length, `${u.id} gap count`).toBeGreaterThan(0);
        for (const g of gap.gaps) {
          expect(g.answers.length, `${u.id} gap answers`).toBeGreaterThan(0);
          expect(g.answers[0].trim().length, `${u.id} gap answer text`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("has exactly 5 full C1 listening units (lc1-01..lc1-05 from Q15)", () => {
    const c1 = getListeningUnits().filter((u) => u.level === "C1");
    expect(c1).toHaveLength(5);
    const ids = c1.map((u) => u.id).sort();
    expect(ids).toEqual(["lc1-01", "lc1-02", "lc1-03", "lc1-04", "lc1-05"]);
    for (const u of c1) {
      expect(u.status, `${u.id} status`).toBe("full");
      expect(u.topic.length, `${u.id} topic`).toBeGreaterThan(0);
    }
  });

  it("every C1 dialogue has 14-18 lines (discussion/debate style), each line referencing a declared speaker", () => {
    const c1 = getListeningUnits().filter((u) => u.level === "C1");
    for (const u of c1) {
      if (u.audioScript.kind !== "dialogue") continue;
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeGreaterThanOrEqual(14);
      expect(u.audioScript.lines.length, `${u.id} line count`).toBeLessThanOrEqual(18);
      const speakerIds = new Set(u.audioScript.speakers.map((s) => s.id));
      for (const line of u.audioScript.lines) {
        expect(speakerIds.has(line.speakerId), `${u.id}: unknown speakerId ${line.speakerId}`).toBe(true);
      }
    }
  });

  it("every C1 monologue has roughly 200-280 words (news/documentary style), from a single declared speaker", () => {
    const c1 = getListeningUnits().filter((u) => u.level === "C1");
    const monologues = c1.filter((u) => u.audioScript.kind === "monologue");
    expect(monologues.length, "at least one monologue unit").toBeGreaterThan(0);
    for (const u of monologues) {
      expect(u.audioScript.speakers, `${u.id} speaker count`).toHaveLength(1);
      const wordCount = u.audioScript.lines
        .map((l) => l.en.trim().split(/\s+/).length)
        .reduce((a, b) => a + b, 0);
      expect(wordCount, `${u.id} word count`).toBeGreaterThanOrEqual(200);
      expect(wordCount, `${u.id} word count`).toBeLessThanOrEqual(280);
    }
  });

  it("every C1 unit has exactly one exercise of each of the 5 required types, with valid MC/gap data", () => {
    const c1 = getListeningUnits().filter((u) => u.level === "C1");
    for (const u of c1) {
      const types = u.exercises.map((e) => e.type).sort();
      expect(types, u.id).toEqual(["dictation", "gap-filling", "multiple-choice", "retelling", "true-false"]);
      const mc = u.exercises.find((e) => e.type === "multiple-choice");
      if (mc?.type === "multiple-choice") {
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeGreaterThanOrEqual(0);
        expect(mc.correctIndex, `${u.id} correctIndex`).toBeLessThan(mc.options.length);
      }
      const gap = u.exercises.find((e) => e.type === "gap-filling");
      if (gap?.type === "gap-filling") {
        expect(gap.gaps.length, `${u.id} gap count`).toBeGreaterThan(0);
        for (const g of gap.gaps) {
          expect(g.answers.length, `${u.id} gap answers`).toBeGreaterThan(0);
          expect(g.answers[0].trim().length, `${u.id} gap answer text`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("has exactly 21 listening units in total across all four levels (6 A2 + 5 B1 + 5 B2 + 5 C1)", () => {
    const units = getListeningUnits();
    expect(units).toHaveLength(21);
    for (const level of ["A2", "B1", "B2", "C1"] as const) {
      expect(units.some((u) => u.level === level), `at least one ${level} unit`).toBe(true);
    }
  });

  it("rejects a unit with an id outside the listening namespace", () => {
    expect(() =>
      ListeningUnitSchema.parse({
        id: "a2-01", // conversational-track id, not a listening one — must not collide
        level: "A2",
        title: "x",
        titleUk: "x",
        topic: "x",
        status: "full",
        audioScript: { kind: "dialogue", speakers: [{ id: "a", nameUk: "А" }], lines: [{ speakerId: "a", en: "Hi." }] },
        exercises: [{ type: "dictation", en: "Hi." }],
      }),
    ).toThrow();
  });

  it("rejects a line that references an undeclared speaker", () => {
    expect(() =>
      ListeningUnitSchema.parse({
        id: "la2-99",
        level: "A2",
        title: "x",
        titleUk: "x",
        topic: "x",
        status: "full",
        audioScript: {
          kind: "dialogue",
          speakers: [{ id: "a", nameUk: "А" }],
          lines: [{ speakerId: "ghost", en: "Hi." }],
        },
        exercises: [{ type: "dictation", en: "Hi." }],
      }),
    ).toThrow();
  });

  it("rejects a monologue with more than one speaker declared", () => {
    expect(() =>
      ListeningUnitSchema.parse({
        id: "la2-98",
        level: "A2",
        title: "x",
        titleUk: "x",
        topic: "x",
        status: "full",
        audioScript: {
          kind: "monologue",
          speakers: [
            { id: "a", nameUk: "А" },
            { id: "b", nameUk: "Б" },
          ],
          lines: [{ speakerId: "a", en: "Hi." }],
        },
        exercises: [{ type: "dictation", en: "Hi." }],
      }),
    ).toThrow();
  });

  it("getListeningUnit throws for an unknown id", () => {
    expect(() => getListeningUnit("zz-99")).toThrow();
  });
});
