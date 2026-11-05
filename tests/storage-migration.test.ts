// @vitest-environment jsdom
/**
 * The storage migration's contract: retired keys carry into their numero
 * homes once, the old keys go away, and loadTable reads the carried table —
 * the whole key-family class pinned, not just one constant.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { migrateStorage } from "../src/ui/domshell.ts";
import { COREYS_DEFAULT, loadTable, saveTable } from "../src/ui/table/table.ts";

beforeEach(() => localStorage.clear());

describe("migrateStorage", () => {
  it("carries retired keys into their numero homes and retires the old keys", () => {
    localStorage.setItem("blackjacko.table", JSON.stringify({ ...COREYS_DEFAULT, deckId: "kenney-small" }));
    localStorage.setItem("blackjacko.credits", JSON.stringify(["deck:english"]));
    localStorage.setItem("bjfx.sfx", JSON.stringify({ some: "map" }));
    migrateStorage();
    expect(localStorage.getItem("blackjacko.table")).toBeNull();
    expect(localStorage.getItem("blackjacko.credits")).toBeNull();
    expect(localStorage.getItem("blackjacko.bjfx")).toBeNull();
    expect(JSON.parse(localStorage.getItem("numero.table") as string)).toMatchObject({ deckId: "kenney-small" });
    expect(JSON.parse(localStorage.getItem("numero.credits") as string)).toEqual(["deck:english"]);
    expect(localStorage.getItem("numero.sfx")).toBe(JSON.stringify({ some: "map" }));
  });

  it("never overwrites a live numero home with a stale retired key", () => {
    localStorage.setItem("numero.table", JSON.stringify({ ...COREYS_DEFAULT, min: 25 }));
    localStorage.setItem("blackjacko.table", JSON.stringify({ ...COREYS_DEFAULT, min: 5 }));
    migrateStorage();
    expect(loadTable().min).toBe(25);
  });
});

describe("loadTable/saveTable on the numero home", () => {
  it("round-trips the deck fields", () => {
    saveTable({ ...COREYS_DEFAULT, deckId: "kenney-medium", deckMode: "random", easyToRead: false });
    const loaded = loadTable();
    expect(loaded.deckId).toBe("kenney-medium");
    expect(loaded.deckMode).toBe("random");
    expect(loaded.easyToRead).toBe(false);
  });

  it("survives an empty store on the defaults", () => {
    localStorage.removeItem("numero.table");
    localStorage.removeItem("blackjacko.table");
    expect(loadTable()).toEqual(COREYS_DEFAULT);
  });
});
