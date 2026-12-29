/**
 * The command bus law: one emit reaches every handler exactly once, and
 * unsubscribed handlers fall silent — the whole vocabulary, one destination.
 * The funds gate and the felt-mute fixtures ride the same battery.
 */
import { describe, it, expect } from "vitest";
import { CommandBus } from "../src/ui/input/bus.ts";
import { BOOK, resolveButtons } from "../src/ui/input/controls.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import type { PlayerView } from "../src/core/strategy/view.ts";
import { playLegality, refusalPhrase, type FundsGate } from "../src/ui/input/human.ts";
import { feltKeysMuted, setFeltMuted } from "../src/ui/domshell.ts";

describe("command bus", () => {
  it("delivers a command to every registered handler", () => {
    const bus = new CommandBus();
    const seen: string[] = [];
    bus.on((c) => seen.push(`${c.kind}#1`));
    bus.on((c) => seen.push(`${c.kind}#2`));
    bus.emit({ kind: "deal" });
    expect(seen).toEqual(["deal#1", "deal#2"]);
  });

  it("stops delivering after unsubscribe", () => {
    const bus = new CommandBus();
    const seen: string[] = [];
    const off = bus.on((c) => seen.push(c.kind));
    bus.on((c) => seen.push(`${c.kind}#2`));
    off();
    bus.emit({ kind: "hit" });
    expect(seen).toEqual(["hit#2"]);
  });

  it("delivers the full vocabulary, payloads intact", () => {
    const bus = new CommandBus();
    const seen: string[] = [];
    bus.on((c) => seen.push(c.kind === "insurance" ? `insurance:${c.take}` : c.kind === "bet" ? `bet:${c.slot}` : c.kind));
    bus.emit({ kind: "insurance", take: true });
    bus.emit({ kind: "surrender" });
    bus.emit({ kind: "rescue" });
    bus.emit({ kind: "bet", slot: 4 });
    expect(seen).toEqual(["insurance:true", "surrender", "rescue", "bet:4"]);
  });
});

describe("the five-button law table (always visible)", () => {
  it("idle: Deal enabled on D; the other four visible and disabled at base labels", () => {
    const r = resolveButtons("idle");
    expect(r.map((b) => b.label)).toEqual(["Deal", "Hit", "Stand", "Split", "Surrender"]);
    expect(r.map((b) => b.key)).toEqual(["D", "H", "S", "P", "R"]);
    expect(r.find((b) => b.id === "deal-double")).toMatchObject({ enabled: true, kind: "deal" });
    expect(r.filter((b) => b.enabled)).toHaveLength(1);
  });

  it("play: five visible; H and S always legal, the rest by flag", () => {
    const none = resolveButtons("play", {});
    expect(none.map((b) => b.label)).toEqual(["Double", "Hit", "Stand", "Split", "Surrender"]);
    expect(none.filter((b) => b.enabled).map((b) => b.kind)).toEqual(["hit", "stand"]);
    const all = resolveButtons("play", { double: true, split: true, surrender: true });
    expect(all.filter((b) => b.enabled)).toHaveLength(5);
    expect(all.find((b) => b.kind === "double")).toMatchObject({ key: "D", label: "Double" });
  });

  it("insurance: Yes/No rebind onto buttons 2 and 3; the rest disabled at base labels", () => {
    const r = resolveButtons("insurance");
    expect(r.map((b) => b.label)).toEqual(["Deal", "Yes", "No", "Split", "Surrender"]);
    expect(r.map((b) => b.key)).toEqual(["D", "Y", "N", "P", "R"]);
    expect(r.filter((b) => b.enabled).map((b) => b.label)).toEqual(["Yes", "No"]);
    expect(r[1].sr).toBe("Yes — take insurance");
    expect(r[2].sr).toBe("No");
  });

  it("insurance with a natural: the Y button speaks even money (ruled 2c.6)", () => {
    const r = resolveButtons("insurance", { evenMoney: true });
    expect(r[1].label).toBe("Yes");
    expect(r[1].sr).toBe("Yes — take even money");
  });

  it("a rescue-legal doubled hand rebinds R to Rescue (ruled 2026-10-30)", () => {
    const r = resolveButtons("play", { rescue: true });
    const fifth = r.find((b) => b.id === "surrender-rescue");
    expect(fifth).toMatchObject({ label: "Rescue", key: "R", kind: "rescue", enabled: true });
  });

  it("busy: everything at base labels, nothing enabled — a round is in flight", () => {
    const r = resolveButtons("busy");
    expect(r.map((b) => b.label)).toEqual(["Deal", "Hit", "Stand", "Split", "Surrender"]);
    expect(r.filter((b) => b.enabled)).toHaveLength(0);
  });

  it("a rescue-legal doubled hand offers Stand and Rescue only — no hit after the double (ruled 2026-10-29)", () => {
    const r = resolveButtons("play", { rescue: true });
    expect(r.find((b) => b.kind === "hit")?.enabled).toBe(false);
    expect(r.find((b) => b.kind === "redouble")?.enabled).toBe(false); // no redouble legality — the D sits out
    expect(r.filter((b) => b.enabled).map((b) => b.kind)).toEqual(["stand", "rescue"]);
  });

  it("a redouble-legal doubled hand lights the D as Redouble (ruled 2026-10-30)", () => {
    const r = resolveButtons("play", { rescue: true, redouble: true });
    expect(r.find((b) => b.id === "deal-double")).toMatchObject({ label: "Redouble", key: "D", kind: "redouble", enabled: true });
    expect(r.filter((b) => b.enabled).map((b) => b.kind)).toEqual(["redouble", "stand", "rescue"]);
  });
});

describe("the prompt's legality law (ruled 2026-10-29)", () => {
  const base = {
    ruleset: blackjackRuleset(),
    cards: [],
    total: 12,
    soft: false,
    cardCount: 2,
    doubled: false,
    fromSplit: false,
    splitOf: 0,
    upcard: 0,
    up: 6,
    canDouble: false,
    canRedouble: false,
    canSplit: false,
    canSurrender: false,
    canRescue: false,
    tc: null,
    rawTc: null,
    runningCount: null,
    decksRemaining: null,
  };
  const view = (over: Partial<typeof base>): PlayerView => ({ ...base, ...over }) as unknown as PlayerView;
  const broke: FundsGate = { double: () => false, split: () => true, insurance: () => true };

  it("hit and stand are always legal on an undoubled hand", () => {
    expect(playLegality(view({}), "H")).toBe(true);
    expect(playLegality(view({}), "S")).toBe(true);
  });

  it("a doubled hand stands, or rescues only when rescue is legal — never hits", () => {
    const doubled = view({ doubled: true, canRescue: true });
    expect(playLegality(doubled, "H")).toBe(false);
    expect(playLegality(doubled, "S")).toBe(true);
    expect(playLegality(doubled, "RESCUE")).toBe(true);
    expect(playLegality(view({ doubled: true }), "RESCUE")).toBe(false);
  });

  it("flag actions honor their flags and the funds gate", () => {
    expect(playLegality(view({ canDouble: true }), "D")).toBe(true);
    expect(playLegality(view({ canDouble: true }), "D", broke)).toBe(false);
    expect(playLegality(view({ canSplit: true }), "P")).toBe(true);
    expect(playLegality(view({}), "P")).toBe(false);
    expect(playLegality(view({ canSurrender: true }), "R")).toBe(true);
    expect(playLegality(view({}), "R")).toBe(false);
  });

  it("the refusal speaks the reason", () => {
    expect(refusalPhrase(view({ doubled: true, canRescue: true }), "H")).toBe("A doubled hand can only stand or rescue.");
    expect(refusalPhrase(view({ canDouble: true }), "D", broke)).toBe("Not enough chips to double.");
    expect(refusalPhrase(view({}), "P")).toBe("That play isn't legal on this hand.");
  });
});

describe("the book button (spec E14)", () => {
  it("is a sixth, always-enabled button: key B, alone on the panel's left", () => {
    expect(BOOK).toEqual({ id: "book", label: "Book", key: "B", kind: "book" });
  });

  it("the bus carries the book command to every handler", () => {
    const bus = new CommandBus();
    const seen: string[] = [];
    bus.on((c) => seen.push(c.kind));
    bus.emit({ kind: "book" });
    expect(seen).toEqual(["book"]);
  });

  it("the five-button law table is untouched by the book", () => {
    expect(resolveButtons("idle")).toHaveLength(5);
    expect(resolveButtons("idle").map((b) => b.key)).toEqual(["D", "H", "S", "P", "R"]);
  });
});

describe("the menu's mute of the felt's keys (ruled 2026-10-30)", () => {
  const ev = (key: string, tagName?: string): KeyboardEvent =>
    ({ key, target: tagName ? { tagName } : null }) as unknown as KeyboardEvent;

  it("a key landing in a form field is muted", () => {
    expect(feltKeysMuted(ev("5", "INPUT"))).toBe(true);
    expect(feltKeysMuted(ev("d", "TEXTAREA"))).toBe(true);
    expect(feltKeysMuted(ev("Escape", "SELECT"))).toBe(true);
  });

  it("with the menu open every felt key stands down; closed, they pass", () => {
    setFeltMuted(true);
    expect(feltKeysMuted(ev("d"))).toBe(true);
    expect(feltKeysMuted(ev("1"))).toBe(true);
    setFeltMuted(false);
    expect(feltKeysMuted(ev("d"))).toBe(false);
  });
});
