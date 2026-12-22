import { describe, expect, it } from "vitest";
import {
  getListeningUnit,
  getListeningUnits,
  ListeningUnitSchema,
} from "@/lib/curriculum-listening";

/**
 * Listening Academy schema guardrails (Q12 of "Черга автоматизації").
 *
 * Q12 is a prep step only: a Zod schema for the new listening track plus one
 * example A2 unit as a format reference. Content for all levels is Q13-Q15,
 * the player UI is Q16, real TTS audio is Q17. These tests only confirm the
 * schema and the one example unit parse correctly and shape the 5 required
 * exercise types.
 */
describe("listening academy schema (Q12)", () => {
  it("parses listening-units.json without throwing, and finds the example unit", () => {
    const units = getListeningUnits();
    expect(units.length).toBeGreaterThanOrEqual(1);
    expect(units.some((u) => u.id === "la2-01")).toBe(true);
  });

  it("example unit la2-01 is A2, status full, with a cafe-ordering topic", () => {
    const unit = getListeningUnit("la2-01");
    expect(unit.level).toBe("A2");
    expect(unit.status).toBe("full");
    expect(unit.topic.length).toBeGreaterThan(0);
  });

  it("dialogue has 4-6 lines, each referencing a declared speaker", () => {
    const unit = getListeningUnit("la2-01");
    expect(unit.audioScript.kind).toBe("dialogue");
    expect(unit.audioScript.lines.length).toBeGreaterThanOrEqual(4);
    expect(unit.audioScript.lines.length).toBeLessThanOrEqual(6);
    const speakerIds = new Set(unit.audioScript.speakers.map((s) => s.id));
    for (const line of unit.audioScript.lines) {
      expect(speakerIds.has(line.speakerId), `unknown speakerId ${line.speakerId}`).toBe(true);
    }
  });

  it("has exactly one exercise of each of the 5 required types", () => {
    const unit = getListeningUnit("la2-01");
    const types = unit.exercises.map((e) => e.type).sort();
    expect(types).toEqual(["dictation", "gap-filling", "multiple-choice", "retelling", "true-false"]);
  });

  it("multiple-choice correctIndex points at a real option", () => {
    const unit = getListeningUnit("la2-01");
    const mc = unit.exercises.find((e) => e.type === "multiple-choice");
    expect(mc).toBeDefined();
    if (mc?.type === "multiple-choice") {
      expect(mc.correctIndex).toBeGreaterThanOrEqual(0);
      expect(mc.correctIndex).toBeLessThan(mc.options.length);
    }
  });

  it("gap-filling has at least one gap, each with a non-empty answer", () => {
    const unit = getListeningUnit("la2-01");
    const gap = unit.exercises.find((e) => e.type === "gap-filling");
    expect(gap).toBeDefined();
    if (gap?.type === "gap-filling") {
      expect(gap.gaps.length).toBeGreaterThan(0);
      for (const g of gap.gaps) {
        expect(g.answers.length).toBeGreaterThan(0);
        expect(g.answers[0].trim().length).toBeGreaterThan(0);
      }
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
