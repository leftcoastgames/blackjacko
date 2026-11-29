/**
 * The pamphlet window (E22) — the house's "orientation guide": the
 * gambler's-fallacy tips the felt's paper opens, printed as the house's
 * corporate slide deck — the gradients, shapes, and emoji bullets are the joke.
 */
import type { TableLayout } from "../layout/table.ts";
import { announce, openModal, closeModal, appRoot, frameDialogPanel, mountUtilityButtons } from "./domshell.ts";

/** The house's rules of the game — honest, terse, the orientation's serious half. */
const RULES: readonly string[] = [
  "Get closer to 21 than the dealer without going over.",
  "Number cards count face value. Face cards count 10. Aces count 1 or 11.",
  "The dealer draws to 16 and stands on 17.",
  "A two-card 21 is a blackjack and pays extra.",
  "You may double your bet on your first two cards.",
  "Split a pair into two hands and play them separately.",
  "Ties are a push. Your bet comes back.",
];

/** The pamphlet's tips — every one a gambler's fallacy the house would love you to believe. */
const TIPS: readonly string[] = [
  "The dealer is due to bust. Stand on your stiff hands.",
  "A run of small cards means a big card is coming.",
  "Always take even money on your blackjack.",
  "A cold table is about to turn. Raise after your losses.",
  "The player at third base leads the whole table.",
  "Never cut the deck after a winning shoe.",
  "Insure your good hands. The house respects loyalty.",
  "Counting doesn't work with six decks.",
  "Leave the shoe after a loss, never after a win.",
];

/** The slide-two bullets — one honest rule, one emoji. */
const RULE_EMOJI: readonly string[] = ["🎯", "🃏", "👔", "🏆", "💰", "🔀", "🤝"];

/** The slide-three bullets — one bad tip, one emoji. */
const TIP_EMOJI: readonly string[] = ["📉", "🔢", "💵", "📈", "🪑", "✂️", "🛡️", "🧮", "🚪"];

/** The window's one stylesheet, injected once: the unfolded trifold, printed as the house's corporate slide deck. */
const PAMPHLET_CSS = `
#numero-pamphlet { position: fixed; z-index: 84; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(94vw, 620px); max-height: 86vh; overflow: auto; box-sizing: border-box;
  background: #f3ead6; color: #22354c; border: 2px solid #8a1c1c; border-radius: 6px;
  font: 14px/1.5 Calibri, 'Segoe UI', sans-serif; padding: 0; display: none; }
#numero-pamphlet[data-open="true"] { display: block; }
#numero-pamphlet .sheet { display: flex; align-items: stretch; aspect-ratio: 8.5 / 11; }
#numero-pamphlet .panel { flex: 1 1 0; position: relative; padding: 0; min-height: 430px; box-sizing: border-box; overflow: hidden; }
#numero-pamphlet .panel + .panel { border-left: 1px solid #d9c8a4; box-shadow: inset 8px 0 9px -7px rgba(58, 42, 26, 0.5); }
#numero-pamphlet .slide1 { background: linear-gradient(170deg, #dff1fb 0%, #b7d7f2 70%, #a8cbec 100%); }
#numero-pamphlet .slide2, #numero-pamphlet .slide3 { background: linear-gradient(180deg, #fbfdff 0%, #eaf3fb 100%); }
#numero-pamphlet .blob { position: absolute; top: -70px; right: -70px; width: 200px; height: 200px; border-radius: 50%;
  background: radial-gradient(circle at 30% 30%, rgba(123, 63, 160, 0.5), rgba(46, 116, 181, 0.25)); }
#numero-pamphlet .swoosh { position: absolute; bottom: -26px; left: -30px; width: 130%; height: 90px;
  background: linear-gradient(90deg, #2e74b5, #7b3fa0); transform: rotate(-4deg); border-radius: 999px; opacity: 0.85; }
#numero-pamphlet .banner { position: absolute; top: 46px; left: -12px; width: 118%; transform: rotate(-2deg);
  background: linear-gradient(120deg, #2e74b5 0%, #7b3fa0 100%); box-shadow: 0 4px 10px rgba(20, 40, 80, 0.4); padding: 14px 26px; }
#numero-pamphlet .banner .big { font: 700 19px Calibri, 'Segoe UI', sans-serif; color: #ffffff; text-shadow: 1px 2px 3px rgba(10, 30, 60, 0.55); }
#numero-pamphlet .banner .small { font: italic 12px Calibri, 'Segoe UI', sans-serif; color: #dce9f7; margin-top: 2px; }
#numero-pamphlet .slot { text-align: center; font-size: 46px; margin-top: 150px; }
#numero-pamphlet .strip { background: linear-gradient(90deg, #2e74b5, #6a9fd8); color: #ffffff;
  font: 700 14px Calibri, 'Segoe UI', sans-serif; padding: 6px 12px; box-shadow: 0 2px 6px rgba(20, 40, 80, 0.3); }
#numero-pamphlet .card { margin: 12px 10px; background: rgba(255, 255, 255, 0.92); border-radius: 10px;
  box-shadow: 0 3px 9px rgba(30, 60, 110, 0.25); padding: 8px 12px 10px; }
#numero-pamphlet .bullet { display: flex; gap: 8px; align-items: flex-start; margin: 9px 0; font-size: 13px; color: #22354c; }
#numero-pamphlet .bullet .e { flex: 0 0 auto; font-size: 15px; }
#numero-pamphlet .ribbon { margin: 12px 10px 0; transform: rotate(-2deg); border-radius: 10px;
  background: linear-gradient(120deg, #f6b73c, #e8590c); box-shadow: 0 3px 9px rgba(120, 70, 10, 0.35);
  padding: 10px 12px; text-align: center; color: #ffffff; font: 700 14px Calibri, 'Segoe UI', sans-serif; }
#numero-pamphlet .ribbon .cheer { font-size: 16px; }
#numero-pamphlet .ribbon .house { font: italic 12px Calibri, 'Segoe UI', sans-serif; margin-top: 2px; }
#numero-pamphlet .tag { position: absolute; bottom: 8px; right: 10px; font: 700 10px Calibri, 'Segoe UI', sans-serif; color: #4a6a94; }
#numero-pamphlet .dots { position: absolute; bottom: 10px; left: 12px; display: flex; gap: 5px; }
#numero-pamphlet .dots .dot { width: 6px; height: 6px; border-radius: 50%; background: #2e74b5; opacity: 0.45; }
#numero-pamphlet .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; background: #8a1c1c;
  color: #f3ead6; border: 1px solid #6a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; z-index: 1; }
#numero-pamphlet button:focus-visible { outline: 2px solid #ffd700; }
#numero-pamphlet-btn { font: 700 12px monospace; background: #8a1c1c; color: #f3ead6; border: 1px solid #6a5a4a;
  border-radius: 6px; padding: 6px 10px; cursor: pointer; }
`;

/** The pamphlet's handle: open from the felt's paper or the Guide button, reflow with the solve. */
export interface PamphletHandle {
  open(): void;
  /** The Guide button rides the utility cluster only while the pamphlet hangs (E22). */
  setVisible(on: boolean): void;
  layout(l: TableLayout): void;
  destroy(): void;
}

/** Mount the pamphlet window: the hidden paper panel, its modal law, and the Guide button (hidden until the effect hangs). */
export function mountPamphlet(): PamphletHandle {
  if (document.getElementById("numero-pamphlet")) {
    return { open: () => undefined, setVisible: () => undefined, layout: () => undefined, destroy: () => undefined };
  }
  const style = document.createElement("style");
  style.id = "numero-pamphlet-style";
  style.textContent = PAMPHLET_CSS;
  document.head.appendChild(style);
  const panel = document.createElement("div");
  panel.id = "numero-pamphlet";
  panel.dataset.open = "false";
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Pamphlet: the house's tips");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "Close";
  close.setAttribute("aria-label", "Close the pamphlet");
  close.addEventListener("click", () => {
    panel.dataset.open = "false";
    closeModal(panel);
  });
  panel.appendChild(close);
  /** Stamp one slide's corner tag and its progress dots. */
  const furnish = (slide: HTMLElement, n: number): void => {
    const tag = document.createElement("div");
    tag.className = "tag";
    tag.textContent = `Slide ${n} of 3`;
    slide.appendChild(tag);
    const dots = document.createElement("div");
    dots.className = "dots";
    for (let d = 0; d < 3; d++) {
      const dot = document.createElement("div");
      dot.className = "dot";
      dots.appendChild(dot);
    }
    slide.appendChild(dots);
  };
  const content = document.createElement("div");
  content.className = "sheet";
  const panels: HTMLElement[] = [];
  for (let p = 0; p < 3; p++) {
    const panel = document.createElement("div");
    panel.className = `panel slide${p + 1}`;
    content.appendChild(panel);
    panels.push(panel);
  }

  // slide one: the title slide — the WordArt banner, the slot, the swoosh, the blob
  const blob = document.createElement("div");
  blob.className = "blob";
  panels[0]!.appendChild(blob);
  const banner = document.createElement("div");
  banner.className = "banner";
  const big = document.createElement("div");
  big.className = "big";
  big.textContent = "NEW PLAYER ORIENTATION";
  banner.appendChild(big);
  const small = document.createElement("div");
  small.className = "small";
  small.textContent = "Tips from your friends at the casino 💼";
  banner.appendChild(small);
  panels[0]!.appendChild(banner);
  const slot = document.createElement("div");
  slot.className = "slot";
  slot.textContent = "🎰";
  panels[0]!.appendChild(slot);
  const swoosh = document.createElement("div");
  swoosh.className = "swoosh";
  panels[0]!.appendChild(swoosh);
  furnish(panels[0]!, 1);

  // slide two: the honest rules — emoji bullets on a content card
  const strip = document.createElement("div");
  strip.className = "strip";
  strip.textContent = "How To Play ✍️";
  panels[1]!.appendChild(strip);
  const card = document.createElement("div");
  card.className = "card";
  for (const [i, rule] of RULES.entries()) {
    const bullet = document.createElement("div");
    bullet.className = "bullet";
    const mark = document.createElement("span");
    mark.className = "e";
    mark.textContent = RULE_EMOJI[i] ?? "•";
    bullet.appendChild(mark);
    const body = document.createElement("span");
    body.textContent = rule;
    bullet.appendChild(body);
    card.appendChild(bullet);
  }
  panels[1]!.appendChild(card);
  furnish(panels[1]!, 2);

  // slide three: the pro tips — emoji bullets, then the mandatory thank-you ribbon
  const strip3 = document.createElement("div");
  strip3.className = "strip";
  strip3.textContent = "Pro Tips From The Pros 💡";
  panels[2]!.appendChild(strip3);
  const card3 = document.createElement("div");
  card3.className = "card";
  for (const [i, tip] of TIPS.entries()) {
    const bullet = document.createElement("div");
    bullet.className = "bullet";
    const mark = document.createElement("span");
    mark.className = "e";
    mark.textContent = TIP_EMOJI[i] ?? "•";
    bullet.appendChild(mark);
    const body = document.createElement("span");
    body.textContent = tip;
    bullet.appendChild(body);
    card3.appendChild(bullet);
  }
  panels[2]!.appendChild(card3);
  const ribbon = document.createElement("div");
  ribbon.className = "ribbon";
  const cheer = document.createElement("div");
  cheer.className = "cheer";
  cheer.textContent = "Thank You! 🎉";
  ribbon.appendChild(cheer);
  const house = document.createElement("div");
  house.className = "house";
  house.textContent = "Compliments of the house. Play smart!";
  ribbon.appendChild(house);
  panels[2]!.appendChild(ribbon);
  furnish(panels[2]!, 3);
  panel.appendChild(content);
  appRoot().appendChild(panel);
  let frame: TableLayout | undefined;
  const openPanel = (): void => {
    panel.dataset.open = "true";
    if (frame) frameDialogPanel(panel, frame);
    openModal(panel, { onClose: () => { panel.dataset.open = "false"; closeModal(panel); } }); // the modal contract: onClose closes — the ESC path rides it, or the felt's keys stay muted (E22)
    close.focus();
    announce("The pamphlet opens: the house's tips.", { important: true });
  };
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "numero-pamphlet-btn";
  trigger.textContent = "Pamphlet";
  trigger.setAttribute("aria-label", "Pamphlet: the house's tips");
  trigger.style.display = "none"; // the Guide door rides the utility cluster only while the pamphlet hangs (E22)
  trigger.addEventListener("click", () => openPanel());
  const cluster = mountUtilityButtons();
  cluster.appendChild(trigger);
  return {
    open: () => openPanel(),
    setVisible(on: boolean): void {
      trigger.style.display = on ? "" : "none";
    },
    layout(l: TableLayout): void {
      frame = l;
      if (panel.dataset.open === "true") frameDialogPanel(panel, l);
    },
    destroy() {
      trigger.remove();
      closeModal(panel);
      panel.remove();
      style.remove();
    },
  };
}