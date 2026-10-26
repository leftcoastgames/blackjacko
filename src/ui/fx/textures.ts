/**
 * The FX texture bakery — every particle, glow, chip, and shard the juice
 * library needs, drawn onto canvases and registered as textures on first use.
 * Zero asset files: the whole visual vocabulary is generated on the felt.
 */
import type Phaser from "phaser";

/** A canvas plus its 2d context, the bakery's working material. */
interface Sheet {
  cv: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
}

/** Paint a texture once per scene by key; returns true when it already existed. */
function ensure(scene: Phaser.Scene, key: string, size: number, paint: (s: Sheet, size: number) => void): boolean {
  if (scene.textures.exists(key)) return true;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const g = cv.getContext("2d");
  if (!g) return true;
  paint({ cv, g }, size);
  scene.textures.addCanvas(key, cv);
  return false;
}

/** A soft radial glow: white-hot center fading to nothing at the rim. */
export function glowTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-glow", 128, (s, n) => {
    const grad = s.g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    s.g.fillStyle = grad;
    s.g.fillRect(0, 0, n, n);
  });
  return "fx-glow";
}

/** A thin white ring, stroked and soft — the ripple and shockwave sprite. */
export function ringTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-ring", 128, (s, n) => {
    s.g.strokeStyle = "rgba(255,255,255,0.95)";
    s.g.lineWidth = n * 0.05;
    s.g.beginPath();
    s.g.arc(n / 2, n / 2, n * 0.44, 0, Math.PI * 2);
    s.g.stroke();
  });
  return "fx-ring";
}

/** A four-point spark — the cheap twinkle that scales everywhere. */
export function sparkTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-spark", 32, (s, n) => {
    const c = n / 2;
    s.g.fillStyle = "#ffffff";
    s.g.beginPath();
    s.g.moveTo(c, 0);
    s.g.lineTo(c + n * 0.09, c - n * 0.09);
    s.g.lineTo(n, c);
    s.g.lineTo(c + n * 0.09, c + n * 0.09);
    s.g.lineTo(c, n);
    s.g.lineTo(c - n * 0.09, c + n * 0.09);
    s.g.lineTo(0, c);
    s.g.lineTo(c - n * 0.09, c - n * 0.09);
    s.g.closePath();
    s.g.fill();
  });
  return "fx-spark";
}

/** A casino chip: colored disc, dashed edge stripes, contrasting rim ticks. */
export function chipTexture(scene: Phaser.Scene, color: number): string {
  const key = `fx-chip-${color}`;
  ensure(scene, key, 64, (s, n) => {
    const c = n / 2;
    const hex = `#${color.toString(16).padStart(6, "0")}`;
    s.g.fillStyle = hex;
    s.g.beginPath();
    s.g.arc(c, c, n * 0.46, 0, Math.PI * 2);
    s.g.fill();
    s.g.strokeStyle = "rgba(255,255,255,0.9)";
    s.g.lineWidth = n * 0.05;
    s.g.setLineDash([n * 0.09, n * 0.075]);
    s.g.beginPath();
    s.g.arc(c, c, n * 0.4, 0, Math.PI * 2);
    s.g.stroke();
    s.g.setLineDash([]);
    s.g.strokeStyle = "rgba(0,0,0,0.35)";
    s.g.lineWidth = n * 0.03;
    s.g.beginPath();
    s.g.arc(c, c, n * 0.27, 0, Math.PI * 2);
    s.g.stroke();
  });
  return key;
}

/** A gold coin: warm disc, darker rim, a bright inner ring — payout rain. */
export function coinTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-coin", 32, (s, n) => {
    const c = n / 2;
    s.g.fillStyle = "#f5c542";
    s.g.beginPath();
    s.g.arc(c, c, n * 0.46, 0, Math.PI * 2);
    s.g.fill();
    s.g.strokeStyle = "#8a6d1d";
    s.g.lineWidth = n * 0.07;
    s.g.beginPath();
    s.g.arc(c, c, n * 0.42, 0, Math.PI * 2);
    s.g.stroke();
    s.g.strokeStyle = "#fff3c4";
    s.g.lineWidth = n * 0.05;
    s.g.beginPath();
    s.g.arc(c, c, n * 0.26, 0, Math.PI * 2);
    s.g.stroke();
  });
  return "fx-coin";
}

/** A glass shard: elongated diamond, the shatter and demolition debris. */
export function shardTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-shard", 24, (s, n) => {
    s.g.fillStyle = "#ffffff";
    s.g.beginPath();
    s.g.moveTo(n * 0.5, 0);
    s.g.lineTo(n, n * 0.38);
    s.g.lineTo(n * 0.5, n);
    s.g.lineTo(0, n * 0.38);
    s.g.closePath();
    s.g.fill();
  });
  return "fx-shard";
}

/** A five-point star — the wishing-well and jackpot twinkle. */
export function starTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-star", 32, (s, n) => {
    const c = n / 2;
    s.g.fillStyle = "#ffffff";
    s.g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? n * 0.46 : n * 0.19;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      if (i === 0) s.g.moveTo(x, y);
      else s.g.lineTo(x, y);
    }
    s.g.closePath();
    s.g.fill();
  });
  return "fx-star";
}

/** A teardrop flame — the streak fire and burning stake. */
export function flameTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-flame", 32, (s, n) => {
    const grad = s.g.createRadialGradient(n / 2, n * 0.62, 0, n / 2, n * 0.62, n * 0.5);
    grad.addColorStop(0, "rgba(255,220,120,1)");
    grad.addColorStop(0.5, "rgba(255,140,40,0.85)");
    grad.addColorStop(1, "rgba(255,80,20,0)");
    s.g.fillStyle = grad;
    s.g.beginPath();
    s.g.moveTo(n / 2, 0);
    s.g.bezierCurveTo(n * 0.85, n * 0.45, n * 0.8, n, n / 2, n);
    s.g.bezierCurveTo(n * 0.2, n, n * 0.15, n * 0.45, n / 2, 0);
    s.g.fill();
  });
  return "fx-flame";
}

/** A soft smoke puff — the expiry poof and the quicksand haze. */
export function smokeTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-smoke", 48, (s, n) => {
    const grad = s.g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    grad.addColorStop(0, "rgba(200,200,200,0.7)");
    grad.addColorStop(1, "rgba(200,200,200,0)");
    s.g.fillStyle = grad;
    s.g.fillRect(0, 0, n, n);
  });
  return "fx-smoke";
}

/** A heart — the Lucky Ladies flutter. */
export function heartTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-heart", 32, (s, n) => {
    s.g.fillStyle = "#ff4f7b";
    s.g.beginPath();
    s.g.moveTo(n / 2, n * 0.92);
    s.g.bezierCurveTo(-n * 0.1, n * 0.45, n * 0.14, n * 0.02, n / 2, n * 0.3);
    s.g.bezierCurveTo(n * 0.86, n * 0.02, n * 1.1, n * 0.45, n / 2, n * 0.92);
    s.g.fill();
  });
  return "fx-heart";
}

/** A rune ring — the promo sigil hologram's rotating base. */
export function sigilTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-sigil", 128, (s, n) => {
    const c = n / 2;
    s.g.strokeStyle = "rgba(255,255,255,0.95)";
    s.g.lineWidth = n * 0.025;
    s.g.beginPath();
    s.g.arc(c, c, n * 0.42, 0, Math.PI * 2);
    s.g.stroke();
    s.g.beginPath();
    s.g.arc(c, c, n * 0.3, 0, Math.PI * 2);
    s.g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      s.g.beginPath();
      s.g.moveTo(c + Math.cos(a) * n * 0.3, c + Math.sin(a) * n * 0.3);
      s.g.lineTo(c + Math.cos(a) * n * 0.42, c + Math.sin(a) * n * 0.42);
      s.g.stroke();
    }
    s.g.fillStyle = "rgba(255,255,255,0.95)";
    s.g.beginPath();
    s.g.moveTo(c, n * 0.36);
    s.g.lineTo(c + n * 0.08, c);
    s.g.lineTo(c, n * 0.64);
    s.g.lineTo(c - n * 0.08, c);
    s.g.closePath();
    s.g.fill();
  });
  return "fx-sigil";
}

/** A solid 4px white square — full-screen washes and tint overlays. */
export function whiteTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-white", 4, (s, n) => {
    s.g.fillStyle = "#ffffff";
    s.g.fillRect(0, 0, n, n);
  });
  return "fx-white";
}

/** A hard-edged letterbox bar texture — the pressure frame's two rails. */
export function barTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-bar", 16, (s, n) => {
    s.g.fillStyle = "#000000";
    s.g.fillRect(0, 0, n, n);
  });
  return "fx-bar";
}

/** A darkness with a hole — the spotlight overlay: black field, clear center. */
export function darkHoleTexture(scene: Phaser.Scene): string {
  ensure(scene, "fx-dark-hole", 512, (s, n) => {
    s.g.fillStyle = "#000000";
    s.g.fillRect(0, 0, n, n);
    const hole = s.g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n * 0.22);
    hole.addColorStop(0, "rgba(0,0,0,1)");
    hole.addColorStop(1, "rgba(0,0,0,0)");
    s.g.globalCompositeOperation = "destination-out";
    s.g.fillStyle = hole;
    s.g.beginPath();
    s.g.arc(n / 2, n / 2, n * 0.22, 0, Math.PI * 2);
    s.g.fill();
    s.g.globalCompositeOperation = "source-over";
  });
  return "fx-dark-hole";
}
