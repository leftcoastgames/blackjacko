// @vitest-environment jsdom
/**
 * The Debug tab's build law: the full game mounts all four tabs (dev excludes
 * nothing), and the tab's absence leaves the player-facing menu whole — the
 * served dist proves the website's face.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { mountDebugMenu, type DebugMenuDeps } from "../src/ui/debug/menu.ts";

const fakeSfx = {
  play: () => {},
  resume: () => {},
  getVolume: () => 0.8,
  setVolume: () => {},
  isMuted: () => false,
  setMuted: () => {},
  list: () => [],
};

describe("the Options menu's Debug tab", () => {
  beforeEach(() => {
    for (const id of ["numero-fx-panel", "numero-fx-style", "numero-utilities"]) {
      document.getElementById(id)?.remove();
    }
    for (const style of [...document.head.querySelectorAll("style")]) style.remove();
  });

  it("the full game mounts the four tabs — Debug included", () => {
    mountDebugMenu({ sfx: fakeSfx } as unknown as DebugMenuDeps);
    const tabs = document.getElementById("numero-fx-tabs");
    expect(tabs).not.toBeNull();
    const names = [...(tabs as HTMLElement).querySelectorAll("button")].map((b) => b.textContent);
    expect(names).toEqual(["Table", "Accessibility", "Audio", "Debug"]);
    expect(document.getElementById("numero-fx-dbg")).not.toBeNull();
  });

  it("the player-facing doors survive the registry — the cluster, the panel, the backquote hook", () => {
    mountDebugMenu({ sfx: fakeSfx } as unknown as DebugMenuDeps);
    expect(document.getElementById("numero-fx-btn")?.textContent).toBe("Options");
    expect(document.getElementById("numero-utilities")).not.toBeNull();
    expect(document.getElementById("numero-fx-table")).not.toBeNull();
    expect(document.getElementById("numero-fx-acc")).not.toBeNull();
    expect(document.getElementById("numero-fx-audio")).not.toBeNull();
  });
});
