// What the published site was built from, as one fingerprint, written to
// dist/sources.json. The forge compares it each hour with the same
// fingerprint of the live sources (forge-ops bitbaum-follow.py) and starts a
// publish only when they differ: the site follows its data without a timer
// on GitHub waking to look (2026-12-15: 6 of 8 three-hourly runs found nothing).
//
// The definition is shared with that script byte for byte, so keep the two
// together: each source's body as served, minus its "generatedAt" (a clock,
// not content), hashed; then the four hashes, one "name hash" line each.
import { createHash } from "node:crypto";

export const FINGERPRINTED = ["map", "packages", "origin", "readings"];

const sha256 = (text) => createHash("sha256").update(text, "utf8").digest("hex");

export const bodyHash = (text) => sha256(text.replace(/"generatedAt"\s*:\s*"[^"]*"/g, ""));

/** hashes: { map, packages, origin, readings } -> hex, or null if any is missing (a snapshot build). */
export function fingerprint(hashes) {
  if (FINGERPRINTED.some((name) => !hashes[name])) return null;
  return sha256(FINGERPRINTED.map((name) => `${name} ${hashes[name]}`).join("\n"));
}
