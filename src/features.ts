/**
 * The feature registry — the build-discrimination face: profiles bake the
 * exclude list into VITE_FEATURES_EXCLUDE, and the runtime asks one question
 * here. Dev, tests, and the local build exclude nothing: everything rides.
 */

/** Every feature the builds can discriminate on — grow this as features land. */
export type FeatureId = "ladder" | "studio" | "testLevel" | "debugTab";

/** Parse a raw exclude list ("ladder,studio") into ids — empty and absent mean nothing excluded. */
export function parseExcluded(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

const EXCLUDED = parseExcluded(import.meta.env.VITE_FEATURES_EXCLUDE as string | undefined);

/** True when the feature rides this build — the one question consumers ask. */
export function featureEnabled(id: FeatureId): boolean {
  return !EXCLUDED.includes(id);
}