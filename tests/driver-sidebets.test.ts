/**
 * The driver's side-bet pump: the side-wager door feeds the resolver, the
 * port calls land in order with the right money, and the bankroll folds the
 * side nets in — the felt's half of the side-bet law, tested headless.
 */
import { describe, expect, it } from "vitest";
import { makeCard } from "../src/core/card.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import { mulberry32 } from "../src/core/rng.ts";
import { Shoe } from "../src/core/shoe.ts";
import type { Action, Strategy } from "../src/core/strategy/view.ts";
import type { SideBetWager } from "../src/core/sidebets.ts";
import { RoundDriver, type RenderPort } from "../src/ui/round/driver.ts";

const c = (rankIdx: number, suit: number): number => makeCard(rankIdx, suit);

const stander: Strategy = { insurance: async () => false, play: async (): Promise<Action> => "S" };

/** A recording render port: every call lands in the log with its money, folding the balance. */
function fakePort(balanceBox: { balance: number }): { port: RenderPort; log: string[] } {
  const log: string[] = [];
  const port: RenderPort = {
    beginRound: () => { log.push("begin"); },
    dealCard: async (_d, _l, role) => { log.push(`deal:${role}`); },
    revealHole: async () => { log.push("hole"); },
    createLine: async () => { log.push("line"); },
    settleLine: async (_line, _outcome, net) => { balanceBox.balance += net; log.push(`settle:${net}`); },
    insuranceSettled: () => { log.push("ins"); },
    dealerBusted: (total) => { log.push(`bust:${total}`); },
    playerTwentyOne: () => { log.push("21"); },
    dealerBlackjack: () => { log.push("dbj"); },
    peek: () => { log.push("peek"); },
    peekClean: () => { log.push("peek-clean"); },
    insuranceOffered: () => { log.push("ins-offer"); },
    insuranceDeclined: () => { log.push("ins-decline"); },
    decision: (action) => { log.push(`act:${action}`); },
    insuranceTaken: () => { log.push("ins-taken"); },
    sideBetSettled: async (spot, _bet, _tier, _won, net) => {
      balanceBox.balance += net;
      log.push(`side@${spot}:${net}`);
    },
    endRound: async () => { log.push("end"); },
    burnCard: async () => { log.push("burn"); },
    updateCounts: () => {},
    setBankroll: () => {},
    cutFlow: async () => 0,
    reconstructFlow: async () => 0,
    relayout: () => {},
  };
  return { port, log };
}

/** A scripted DriverShoe: the first deals come from the script, the rest from a seeded shoe. */
function scriptedShoe(script: number[]) {
  const ruleset = blackjackRuleset({ decks: 6, s17: true });
  const real = new Shoe(ruleset, mulberry32(3));
  const queue = [...script];
  return {
    deal: (): number => (queue.length > 0 ? (queue.shift() as number) : real.deal()),
    remaining: () => real.remaining(),
    dealtCount: () => real.dealtCount(),
    needsShuffle: () => false,
    shuffle: () => real.shuffle(),
    cut: (at: number) => real.cut(at),
    discard: (card: number) => real.discard(card),
    recycleDiscards: () => real.recycleDiscards(),
    reconstruct: (q: number[], seen: number[], at: number) => real.reconstruct(q, seen, at),
    cards: real.cards,
    total: real.total,
    cutIndex: real.cutIndex,
    count: real.count,
  };
}

/** Drive one round through a fresh driver; resolves when the felt is idle again. */
async function playOnce(script: number[], sideBets?: () => SideBetWager[]): Promise<{ log: string[]; balanceBox: { balance: number } }> {
  const balanceBox = { balance: 200 };
  const { port, log } = fakePort(balanceBox);
  const handlers: ((c: { kind: string; take?: boolean }) => void)[] = [];
  const ruleset = blackjackRuleset({ decks: 6, s17: true });
  new RoundDriver({
    bus: { on: (h) => { handlers.push(h); return () => undefined; } },
    strategy: stander,
    port,
    controls: { setMode: () => undefined },
    announce: () => undefined,
    ruleset,
    rulesetOf: () => ruleset,
    makeShoe: () => scriptedShoe(script),
    bankrollProvider: () => balanceBox.balance,
    betUnits: 1,
    wager: () => 1,
    sideBets,
  });
  for (const h of handlers) h({ kind: "deal" });
  await new Promise((r) => setTimeout(r, 40));
  return { log, balanceBox };
}

describe("the driver's side-bet pump", () => {
  it("stakes the door's wagers, settles at the port, folds the net into the bankroll", async () => {
    // player queen-hearts pair (20, stands), dealer 3 + queen draws a four -> 17: player wins
    const { log, balanceBox } = await playOnce([c(11, 1), c(3, 3), c(11, 1), c(12, 3), c(4, 3)], () => [
      { bet: "lucky-ladies", stake: 2 },
    ]);
    expect(log).toContain("side@0:250");
    // bankroll: 200 + side 250 (the 125:1 pair at stake 2) + main win 1
    expect(balanceBox.balance).toBe(451);
    expect(log.indexOf("side@0:250")).toBeLessThan(log.indexOf("end"));
  });

  it("maps two staked bets to their felt spots and settles both", async () => {
    // dealer 7 + 9 = 16 draws a seven -> bust with 3 cards; Buster pays, Lucky Ladies loses (18)
    const { log, balanceBox } = await playOnce([c(7, 0), c(6, 1), c(11, 1), c(8, 2), c(7, 3)], () => [
      { bet: "lucky-ladies", stake: 1 },
      { bet: "buster", stake: 3 },
    ]);
    expect(log).toContain("side@0:-1");
    expect(log).toContain("side@1:6");
    // bankroll: 200 - 1 (ladies) + 6 (buster) + 1 (player 18 v dealer bust 23)
    expect(balanceBox.balance).toBe(206);
  });

  it("maps a lone right-ear stake to its own spot — the loss lands where the chips stand, never the empty left", async () => {
    // player 6+5=11 stands, dealer 7+9=16 draws a two -> 18 stands: the Buster loses, the main loses
    const { log, balanceBox } = await playOnce([c(6, 1), c(7, 0), c(5, 2), c(9, 3), c(2, 3)], () => [
      { bet: "buster", stake: 3, spot: 1 },
    ]);
    expect(log).toContain("side@1:-3"); // the loss is spoken at the RIGHT ear — the empty left never swallows it
    expect(balanceBox.balance).toBe(196); // 200 - 3 (buster) - 1 (main 11 v 18)
  });

  it("awaits the settle's flight before the round-end sweep — the natural path cannot strand a landing mint at the ear", async () => {
    // player T+7 = 17 — over 13 WINS; dealer A+T — the natural settles the initial group right at the reveal,
    // so the sweep sits milliseconds behind the mint: the pump must await it or the chips land after the sweep
    // and the next door stakes them (the operator's report, ruled 2026-11-07)
    let settled = false;
    let raced = false;
    const balanceBox = { balance: 200 };
    const { port, log } = fakePort(balanceBox);
    port.sideBetSettled = async (spot, _bet, _tier, _won, net) => {
      await new Promise((r) => setTimeout(r, 30)); // the mint's flight takes real milliseconds
      settled = true;
      balanceBox.balance += net;
      log.push(`side@${spot}:${net}`);
    };
    port.endRound = async () => {
      raced = !settled;
      log.push("end");
    };
    const handlers: ((c: { kind: string }) => void)[] = [];
    const ruleset = blackjackRuleset({ decks: 6, s17: true });
    new RoundDriver({
      bus: { on: (h) => { handlers.push(h); return () => undefined; } },
      strategy: stander,
      port,
      controls: { setMode: () => undefined },
      announce: () => undefined,
      ruleset,
      rulesetOf: () => ruleset,
      makeShoe: () => scriptedShoe([c(9, 1), c(0, 0), c(6, 3), c(9, 0)]),
      bankrollProvider: () => balanceBox.balance,
      betUnits: 1,
      wager: () => 1,
      sideBets: () => [{ bet: "over13", stake: 1, spot: 0 }],
    });
    for (const h of handlers) h({ kind: "deal" });
    await new Promise((r) => setTimeout(r, 60));
    expect(settled).toBe(true); // the flight really resolved
    expect(raced).toBe(false); // endRound waited for it — the sweep never ran blind
    expect(log.indexOf("side@0:1")).toBeLessThan(log.indexOf("end"));
    expect(balanceBox.balance).toBe(200); // 200 + 1 (over 13 wins at 1:1) - 1 (the main loses to the natural)
  });

  it("no side-wager door: no side calls, the round plays untouched", async () => {
    const { log } = await playOnce([c(11, 1), c(3, 3), c(11, 1), c(12, 3), c(4, 3)]);
    expect(log.some((l) => l.startsWith("side:"))).toBe(false);
  });

  it("the decision port call lands (the duplicate-case fix)", async () => {
    const { log } = await playOnce([c(11, 1), c(3, 3), c(11, 1), c(12, 3), c(4, 3)]);
    expect(log).toContain("act:S");
  });
});
