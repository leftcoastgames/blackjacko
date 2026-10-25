/**
 * The session seed — the one number every deterministic stream derives from.
 * `?seed=` names it; an absent seed draws a fresh random one per session.
 * Child streams keep decoration from ever perturbing the cards.
 */
import { hashStringToSeed, mulberry32, type RngFn } from "../core/rng.ts";

/** The session seed: `?seed=` as an int (or hashed string); absent, a fresh random draw. */
export function sessionSeed(search: string = window.location.search): number {
  const raw = new URLSearchParams(search).get("seed");
  if (raw === null || raw === "") return (Math.random() * 0x100000000) >>> 0;
  return /^[0-9]+$/.test(raw) ? (Number(raw) >>> 0) : hashStringToSeed(raw);
}

/** Branch a child stream off the session seed — deterministic, shuffle-safe. */
export function deriveStream(seed: number, salt: number): RngFn {
  return mulberry32(((seed ^ salt) >>> 0) || 1);
}