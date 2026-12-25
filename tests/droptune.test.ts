import { describe, expect, it } from "vitest";
import { DropTape, type DropGate } from "../src/ui/chips/droptune.ts";
import type { PromoDef } from "../src/core/promos.ts";

const g = (id: string, declined = false): DropGate => ({ chip: declined ? null : ({ id } as unknown as PromoDef), declined });

describe("the drop tape (the standing-window rework)", () => {
  it("the first mint records, the replayed mint re-serves the recorded gate — never re-rolling", () => {
    const tape = new DropTape();
    let rolls = 0;
    const serve = () => tape.serve(() => {
      rolls++;
      return g("mulligan-1");
    });
    const first = serve();
    expect(rolls).toBe(1); // the first mint rolled
    tape.restoreCursor(0); // the rewind — the replay re-serves from the tape's start
    const replayed = serve();
    expect(rolls).toBe(1); // the replay never re-rolled
    expect(replayed.chip?.id).toBe(first.chip?.id); // the same recorded gate
  });

  it("the cursor rewinds — the replay re-serves from the anchor's tape, the new mints roll fresh", () => {
    const tape = new DropTape();
    tape.serve(() => g("mulligan-1")); // the first call — recorded
    tape.serve(() => g("hot-hand-1")); // the second call — recorded
    const cursor = tape.cursor();
    expect(cursor).toBe(2); // the window's capture: two calls stood
    tape.restoreCursor(1); // the rewind: back to after the first call
    const replayed = tape.serve(() => {
      throw new Error("the recorded range never re-rolls");
    });
    expect(replayed.chip?.id).toBe("hot-hand-1"); // the second call's gate re-served
    const fresh = tape.serve(() => g("airbag")); // beyond the recorded range — a new roll
    expect(fresh.chip?.id).toBe("airbag");
  });

  it("beginRound resets the call counter and dies the old tape — the window died with the deal", () => {
    const tape = new DropTape();
    tape.serve(() => g("mulligan-1"));
    tape.beginRound(); // the next hand's deal — the commit point
    const fresh = tape.serve(() => g("hot-hand-1")); // a fresh roll — the old tape died
    expect(fresh.chip?.id).toBe("hot-hand-1");
    let rolls = 0;
    const again = tape.serve(() => {
      rolls++;
      return g("airbag");
    });
    expect(rolls).toBe(1); // the replay records its own round's gates
    expect(again.chip?.id).toBe("airbag");
  });
});