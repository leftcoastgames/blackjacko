// @vitest-environment jsdom
/**
 * The ladder's law (erratum E16): the tables, stakes, buy-ins, win thresholds,
 * rosters, and rooms are exactly the ruled numbers — and the progression's
 * gates, persistence, and advance order hold.
 */
import { describe, expect, it } from "vitest";
import { LEVELS, LEVEL_ORDER, tableOf } from "../src/levels/levels.ts";
import { advance, beaten, initial, load, playedShoe, qualified, save, setLevel } from "../src/levels/progress.ts";

describe("the ladder's data (E16)", () => {
  it("the five levels carry the ruled tables, rosters, stakes, and money", () => {
    expect(LEVELS.tutorial.table).toMatchObject({ decks: 1, pen: 1, s17: true });
    expect(LEVELS.tutorial.sideA).toBe("over13");
    expect(LEVELS.tutorial.sideB).toBe("under13");
    expect(LEVELS.tutorial.min).toBe(1);
    expect(LEVELS.tutorial.max).toBe(25);
    expect(LEVELS.tutorial.sideMin).toBe(1);
    expect(LEVELS.tutorial.sideMax).toBe(25);
    expect(LEVELS.tutorial.buyIn).toBe(75);
    expect(LEVELS.tutorial.winningsToWin).toBe(40);
    expect(LEVELS.one.table).toMatchObject({ decks: 2, pen: 0.5, s17: true });
    expect(LEVELS.one.sideA).toBe("perfect-pairs");
    expect(LEVELS.one.sideB).toBe("royal-match");
    expect(LEVELS.one.min).toBe(5);
    expect(LEVELS.one.max).toBe(100);
    expect(LEVELS.one.sideMin).toBe(1);
    expect(LEVELS.one.sideMax).toBe(50);
    expect(LEVELS.one.buyIn).toBe(500);
    expect(LEVELS.one.winningsToWin).toBe(200);
    expect(LEVELS.two.table).toMatchObject({ decks: 6, pen: 0.75, s17: false });
    expect(LEVELS.two.sideA).toBe("lucky-ladies");
    expect(LEVELS.two.sideB).toBe("buster");
    expect(LEVELS.two.min).toBe(25);
    expect(LEVELS.two.max).toBe(500);
    expect(LEVELS.two.sideMin).toBe(25);
    expect(LEVELS.two.sideMax).toBe(75);
    expect(LEVELS.two.buyIn).toBe(2000);
    expect(LEVELS.two.winningsToWin).toBe(1500);
    expect(LEVELS.three.table).toMatchObject({ decks: 6, s17: false, csm: { decks: 4, refillEvery: 3 }, bjPayout: 1.2 }); // the machine replaces the freshShoe stand-in (ruled 2026-11-07)
    expect(LEVELS.three.sideA).toBe("lucky-lucky");
    expect(LEVELS.three.sideB).toBe("twenty-one-plus-three");
    expect(LEVELS.three.min).toBe(50);
    expect(LEVELS.three.max).toBe(1000);
    expect(LEVELS.three.sideMin).toBe(25);
    expect(LEVELS.three.sideMax).toBe(100);
    expect(LEVELS.three.buyIn).toBe(5000);
    expect(LEVELS.three.winningsToWin).toBe(6000);
    expect(LEVELS.bonus.table).toMatchObject({ game: "sp21", decks: 8, pen: 0.75, s17: false, sp21Redoubles: true });
    expect(LEVELS.bonus.sideA).toBe("match-the-dealer");
    expect(LEVELS.bonus.sideB).toBe("buster");
    expect(LEVELS.bonus.min).toBe(100);
    expect(LEVELS.bonus.max).toBe(2000);
    expect(LEVELS.bonus.sideMin).toBe(25);
    expect(LEVELS.bonus.sideMax).toBe(100);
    expect(LEVELS.bonus.buyIn).toBe(8000);
    expect(LEVELS.bonus.winningsToWin).toBe(12500);
  });
  it("the rooms ride the ruled mapping — Tutorial and 1 share room 1, the Bonus takes the penthouse", () => {
    expect(LEVELS.sandbox.room).toBe(0);
    expect(LEVELS.tutorial.room).toBe(0);
    expect(LEVELS.one.room).toBe(0);
    expect(LEVELS.two.room).toBe(1);
    expect(LEVELS.three.room).toBe(2);
    expect(LEVELS.bonus.room).toBe(3);
  });
  it("the level's table derives as the shape over Corey's defaults with the stakes and picks folded in", () => {
    const t = tableOf(LEVELS.one);
    expect(t.decks).toBe(2);
    expect(t.pen).toBe(0.5);
    expect(t.min).toBe(5);
    expect(t.max).toBe(100);
    expect(t.sideMin).toBe(1);
    expect(t.sideMax).toBe(50);
    expect(t.sideA).toBe("perfect-pairs");
    expect(tableOf(LEVELS.sandbox).deckId).toBe("english"); // the defaults stand under the sandbox
  });
});

describe("the progression's gates and order", () => {
  it("fresh felt: the sandbox boots — the campaign starts from the door", () => {
    const s = initial();
    expect(s.level).toBe("sandbox");
    expect(s.unlocked).toEqual(["sandbox", "tutorial"]);
    expect(s.shoes).toBe(0);
    expect(qualified(s, 100_000)).toBe(false); // the sandbox never ends
  });
  it("the win gate needs a full shoe AND buy-in plus the threshold — neither alone", () => {
    const s = setLevel(initial(), "tutorial");
    const bank = LEVELS.tutorial.buyIn + (LEVELS.tutorial.winningsToWin ?? 0);
    expect(qualified(s, bank)).toBe(false); // the money without the shoe
    const shod = playedShoe(s);
    expect(qualified(shod, bank)).toBe(true);
    expect(qualified(shod, bank - 1)).toBe(false); // a dollar short stays
  });
  it("the sandbox never qualifies — it never ends", () => {
    const s = setLevel(initial(), "sandbox");
    expect(qualified(playedShoe(s), 100_000)).toBe(false);
  });
  it("advance walks the order, unlocks, and zeroes the shoes — the Bonus is the terminus", () => {
    let s = setLevel(initial(), "tutorial");
    for (const id of ["one", "two", "three", "bonus"] as const) {
      s = playedShoe(s);
      s = advance(s);
      expect(s.level).toBe(id);
      expect(s.unlocked).toContain(id);
      expect(s.shoes).toBe(0);
    }
    const terminus = advance(s);
    expect(terminus.level).toBe("bonus");
    expect(terminus).toEqual(s);
    expect(LEVEL_ORDER[LEVEL_ORDER.length - 1]).toBe("bonus");
  });
  it("setLevel jumps and unlocks without touching the shoes of other levels", () => {
    const s = setLevel(initial(), "three");
    expect(s.level).toBe("three");
    expect(s.unlocked).toContain("three");
    expect(s.shoes).toBe(0);
  });
  it("beaten marks the campaign won — and every transition carries the win (ruled 2026-11-14)", () => {
    expect(initial().won).toBeUndefined(); // the fresh campaign is unbeaten
    let s = setLevel(advance(playedShoe(initial())), "bonus");
    s = beaten(s);
    expect(s.won).toBe(true);
    s = advance(s); // the terminus no-op never un-beats the game
    expect(s.won).toBe(true);
    s = setLevel(s, "one"); // the testLevel jump carries it too
    expect(s.won).toBe(true);
    save(s);
    expect(load()).toEqual(s); // the win round-trips through the save
    localStorage.removeItem("numero.progress");
  });
  it("load validates: garbage and partial shapes fall back to the fresh campaign", () => {
    localStorage.setItem("numero.progress", "not json at all");
    expect(load()).toEqual(initial());
    localStorage.setItem("numero.progress", JSON.stringify({ level: "nope", unlocked: ["nope"], shoes: -3 }));
    const s = load();
    expect(s.level).toBe("sandbox");
    expect(s.unlocked).toContain("tutorial");
    expect(s.shoes).toBe(0);
    localStorage.setItem("numero.progress", JSON.stringify({ level: "two", unlocked: ["sandbox", "tutorial", "two"], shoes: 3 }));
    const loaded = load();
    expect(loaded.level).toBe("two");
    expect(loaded.shoes).toBe(3);
    localStorage.removeItem("numero.progress");
  });
  it("save round-trips through load", () => {
    const s = setLevel(advance(playedShoe(initial())), "two");
    save(s);
    expect(load()).toEqual(s);
    localStorage.removeItem("numero.progress");
  });
});