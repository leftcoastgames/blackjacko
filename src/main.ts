/**
 * The bootstrap: one Phaser.Game in RESIZE scale mode inside the #game
 * element, hosting the felt scene. The DOM shell carries the accessibility
 * layer and zone variables; both surfaces re-solve from the one solver.
 */
import Phaser from "phaser";
import { FELT } from "./config.ts";
import { FeltScene } from "./scenes/feltscene.ts";
import { applyZones, cardScale, chipScale, textScale, mountDomShell } from "./ui/domshell.ts";
import { solveTable } from "./layout/table.ts";

mountDomShell();
const applyDomZones = (): void => {
  if (window.innerWidth <= 0 || window.innerHeight <= 0) return; // a minimized window's degenerate solve never paints
  applyZones(solveTable(window.innerWidth, window.innerHeight, { cardScale: cardScale(), chipScale: chipScale(), textScale: textScale() }));
};
applyDomZones();
window.addEventListener("resize", applyDomZones);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: FELT.background,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  scene: [FeltScene],
});
(window as unknown as { __game?: Phaser.Game }).__game = game; // TEMP: the audio diagnosis (Addendum 134)

// the mobile rotation race: resize fires with stale dimensions (or not at all on some
// Androids) — a settle, a forced parent re-measure, and the DOM zones re-solve fresh
window.addEventListener("orientationchange", () => {
  setTimeout(() => {
    game.scale.refresh();
    applyDomZones();
  }, 300);
});
window.visualViewport?.addEventListener("resize", applyDomZones);
