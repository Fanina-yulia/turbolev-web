import { describe, expect, it } from "vitest";
import { getUnit, getUnits, nextUnit } from "@/lib/curriculum";
import { getListeningUnits } from "@/lib/curriculum-listening";

/**
 * Progression guardrails (Q10): with all 60 units (15 A2 + 15 B1 + 15 B2 + 15 C1)
 * now "full" (Q1-Q9 done), nextUnit() must walk the whole A2 -> B1 -> B2 -> C1
 * ladder in order, with no gaps or repeats, and stop cleanly after the last
 * C1 unit.
 */
describe("curriculum progression", () => {
  const units = getUnits();

  it("has exactly 60 units: 15 each of A2, B1, B2, C1", () => {
    expect(units).toHaveLength(60);
    for (const level of ["A2", "B1", "B2", "C1"] as const) {
      expect(units.filter((u) => u.level === level), level).toHaveLength(15);
    }
  });

  it("sorts strictly by level order (A2 < B1 < B2 < C1), then by id within a level", () => {
    const levelOrder = { A2: 0, B1: 1, B2: 2, C1: 3 } as const;
    for (let i = 1; i < units.length; i++) {
      const prev = units[i - 1];
      const cur = units[i];
      const prevRank = levelOrder[prev.level];
      const curRank = levelOrder[cur.level];
      expect(curRank, `${prev.id} -> ${cur.id} level order`).toBeGreaterThanOrEqual(prevRank);
      if (curRank === prevRank) {
        expect(cur.id.localeCompare(prev.id), `${prev.id} -> ${cur.id} id order`).toBeGreaterThan(0);
      }
    }
  });

  it("nextUnit(null) returns the very first unit (a2-01)", () => {
    const first = nextUnit(null);
    expect(first?.id).toBe("a2-01");
  });

  it("walking nextUnit() from the start visits all 60 units exactly once, in order, then null", () => {
    const visited: string[] = [];
    let current = nextUnit(null);
    while (current) {
      visited.push(current.id);
      current = nextUnit(current.id);
    }
    expect(visited).toHaveLength(60);
    expect(new Set(visited).size, "no duplicates").toBe(60);
    expect(visited).toEqual(units.map((u) => u.id));
  });

  it("crosses the B1 -> B2 boundary correctly", () => {
    const lastB1 = nextUnit("b1-14");
    expect(lastB1?.id).toBe("b1-15");
    const firstB2 = nextUnit("b1-15");
    expect(firstB2?.id).toBe("b2-01");
  });

  it("crosses the B2 -> C1 boundary correctly", () => {
    const lastB2 = nextUnit("b2-14");
    expect(lastB2?.id).toBe("b2-15");
    const firstC1 = nextUnit("b2-15");
    expect(firstC1?.id).toBe("c1-01");
  });

  it("returns null after the last C1 unit (c1-15)", () => {
    expect(nextUnit("c1-15")).toBeNull();
  });

  it("throws for an unknown unit id", () => {
    expect(() => nextUnit("zz-99")).toThrow();
    expect(() => getUnit("zz-99")).toThrow();
  });

  it("getUnit resolves every id returned by getUnits()", () => {
    for (const u of units) {
      expect(getUnit(u.id).id).toBe(u.id);
    }
  });
});

/**
 * Q18 guardrail: Listening Academy is an additional, parallel track and must
 * never leak into the main conversational progression (getUnits/nextUnit) or
 * vice versa — the two id namespaces (a2-/b1-/b2-/c1- vs l*-) must stay
 * disjoint, and nextUnit's walk must still visit exactly the 60 conversational
 * units even though 21 listening units now also exist in the project.
 */
describe("Listening Academy stays a separate track (Q18)", () => {
  it("conversational and listening unit ids never collide", () => {
    const conversationalIds = new Set(getUnits().map((u) => u.id));
    const listeningIds = getListeningUnits().map((u) => u.id);
    expect(listeningIds.length).toBeGreaterThan(0);
    for (const id of listeningIds) {
      expect(conversationalIds.has(id), `listening id ${id} must not shadow a conversational unit`).toBe(false);
    }
  });

  it("nextUnit() never returns a listening unit id", () => {
    const listeningIds = new Set(getListeningUnits().map((u) => u.id));
    let current = nextUnit(null);
    while (current) {
      expect(listeningIds.has(current.id)).toBe(false);
      current = nextUnit(current.id);
    }
  });
});
