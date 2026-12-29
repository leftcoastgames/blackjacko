/**
 * The accuracy tally's law: decisions fold into all three scopes, the shoe
 * reset freezes "last" and cleans "this shoe", and the session never resets —
 * the referee's books stay balanced across every boundary.
 */
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { AccuracyTally } from "../src/ui/book/accuracy.ts";

describe("AccuracyTally — the referee's books", () => {
  it("folds decisions into this shoe and the session", () => {
    const t = new AccuracyTally();
    t.record(true);
    t.record(true);
    t.record(false);
    const s = t.snapshot();
    expect(s.shoe).toBe("67% (2/3)");
    expect(s.session).toBe("67% (2/3)");
    expect(s.last).toBe("—");
  });

  it("the shuffle beat freezes the shoe into last and starts clean", () => {
    const t = new AccuracyTally();
    t.record(true);
    t.record(false);
    t.endShoe();
    const s = t.snapshot();
    expect(s.last).toBe("50% (1/2)");
    expect(s.shoe).toBe("—");
    t.record(true);
    expect(t.snapshot().shoe).toBe("100% (1/1)");
    expect(t.snapshot().last).toBe("50% (1/2)");
  });

  it("the session carries across shoes — it never resets", () => {
    const t = new AccuracyTally();
    t.record(true);
    t.endShoe();
    t.record(false);
    t.record(false);
    expect(t.snapshot().session).toBe("33% (1/3)");
  });

  it("an empty tally speaks with a dash, not a division by zero", () => {
    const t = new AccuracyTally();
    const s = t.snapshot();
    expect(s.shoe).toBe("—");
    expect(s.last).toBe("—");
    expect(s.session).toBe("—");
    expect(s.mistake).toBe("—");
  });

  it("the most recent mistake persists — through correct plays and across the shoe reset", () => {
    const t = new AccuracyTally();
    t.record(false, "Hitting 12 v 5");
    expect(t.snapshot().mistake).toBe("Hitting 12 v 5");
    t.record(true);
    expect(t.snapshot().mistake).toBe("Hitting 12 v 5");
    t.endShoe();
    expect(t.snapshot().mistake).toBe("Hitting 12 v 5");
    t.record(false, "Standing 12 v 5 (TC -4)");
    expect(t.snapshot().mistake).toBe("Standing 12 v 5 (TC -4)");
  });

  it("the retry's reset clears every scope at once — the new buy-in starts fresh", () => {
    const t = new AccuracyTally();
    t.record(true);
    t.record(false, "Hitting 12 v 5");
    t.endShoe();
    t.record(false);
    t.record(false);
    t.reset();
    const s = t.snapshot();
    expect(s.shoe).toBe("—");
    expect(s.last).toBe("—");
    expect(s.session).toBe("—");
    expect(s.mistake).toBe("—"); // the last mistake line forgets too
  });
});