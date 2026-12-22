import { describe, expect, it } from "vitest";
import { getUnits } from "@/lib/curriculum";

/**
 * Content-length guardrails for units.json.
 *
 * These targets track "Черга автоматизації" in the project plan doc:
 * A2 and B1 units have both been expanded from the original 8/6 shortcut to
 * the originally planned 12 sentenceConstructor items / 8 dictation items
 * per unit (Q1-Q3 done). Keep the per-level expectations here in sync with
 * that queue so a future automated run can tell, from the test suite alone,
 * which levels are done.
 */
describe("units content", () => {
  const units = getUnits();

  it("has 15 A2 and 15 B1 units, each status full", () => {
    const a2 = units.filter((u) => u.level === "A2");
    const b1 = units.filter((u) => u.level === "B1");
    expect(a2).toHaveLength(15);
    expect(b1).toHaveLength(15);
    for (const u of [...a2, ...b1]) {
      expect(u.status).toBe("full");
    }
  });

  it("every A2 unit has 12 sentenceConstructor items", () => {
    const a2 = units.filter((u) => u.level === "A2");
    for (const u of a2) {
      expect(u.sentenceConstructor?.length, `${u.id} sentenceConstructor`).toBe(12);
    }
  });

  it("every A2 unit has 8 dictation items", () => {
    const a2 = units.filter((u) => u.level === "A2");
    for (const u of a2) {
      expect(u.dictation?.length, `${u.id} dictation`).toBe(8);
    }
  });

  it("every B1 unit has 8 dictation items", () => {
    const b1 = units.filter((u) => u.level === "B1");
    for (const u of b1) {
      expect(u.dictation?.length, `${u.id} dictation`).toBe(8);
    }
  });

  it("every B1 unit has 12 sentenceConstructor items", () => {
    const b1 = units.filter((u) => u.level === "B1");
    for (const u of b1) {
      expect(u.sentenceConstructor?.length, `${u.id} sentenceConstructor`).toBe(12);
    }
  });

  it("has all 15 full B2 units with 12 sentenceConstructor / 8 dictation items (Q4-Q6 done)", () => {
    const b2 = units.filter((u) => u.level === "B2");
    expect(b2.length, "B2 units").toBe(15);
    for (const u of b2) {
      expect(u.status, `${u.id} status`).toBe("full");
      expect(u.sentenceConstructor?.length, `${u.id} sentenceConstructor`).toBe(12);
      expect(u.dictation?.length, `${u.id} dictation`).toBe(8);
    }
  });

  it("has at least 10 full C1 units with 12 sentenceConstructor / 8 dictation items (Q7-Q8 done, Q9 adds the rest)", () => {
    const c1 = units.filter((u) => u.level === "C1");
    expect(c1.length, "C1 units").toBeGreaterThanOrEqual(10);
    for (const u of c1) {
      expect(u.status, `${u.id} status`).toBe("full");
      expect(u.sentenceConstructor?.length, `${u.id} sentenceConstructor`).toBe(12);
      expect(u.dictation?.length, `${u.id} dictation`).toBe(8);
    }
  });

  it("no unit has fewer than 8 vocabulary items when status is full", () => {
    for (const u of units) {
      if (u.status === "full") {
        expect(u.vocabulary.length, `${u.id} vocabulary`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it("sentenceConstructor items have non-empty uk/en/hint/mistake fields", () => {
    for (const u of units) {
      for (const item of u.sentenceConstructor ?? []) {
        expect(item.uk.trim().length, `${u.id} sentenceConstructor uk`).toBeGreaterThan(0);
        expect(item.en.trim().length, `${u.id} sentenceConstructor en`).toBeGreaterThan(0);
        expect(item.hintUk.trim().length, `${u.id} sentenceConstructor hintUk`).toBeGreaterThan(0);
        expect(item.commonMistakeUk.trim().length, `${u.id} sentenceConstructor commonMistakeUk`).toBeGreaterThan(0);
        expect(item.acceptableVariants.length, `${u.id} sentenceConstructor acceptableVariants`).toBeGreaterThan(0);
      }
    }
  });
});
