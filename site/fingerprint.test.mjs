import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyHash, fingerprint } from "./fingerprint.mjs";

// The same vector is in forge-ops test-bitbaum-follow.sh: if either side's
// definition changes, one of the two tests fails instead of the forge
// publishing every hour (or never).
const hashes = {
  map: bodyHash('{"generatedAt":"2026-12-15T11:41:42.829Z","projects":[1]}'),
  packages: bodyHash('{"a":1}'),
  origin: bodyHash("[]"),
  readings: bodyHash('{"generatedAt": "x", "r":2}'),
};

test("the fingerprint matches the vector the forge checks", () => {
  assert.equal(hashes.map, "711b6668acaf4ba9727d453159074e0fdaa1c8c5fffe94f5b6f2ca52f42c267a");
  assert.equal(fingerprint(hashes), "c330bc1c5fce4c7ace481130c6d2e69fcd6a537136aa70e92c734c98c1ae54e5");
});

test("a new generatedAt is not new content", () => {
  assert.equal(bodyHash('{"generatedAt":"2027-01-01T00:00:00Z","projects":[1]}'), hashes.map);
});

test("a changed source changes the fingerprint", () => {
  assert.notEqual(fingerprint({ ...hashes, map: bodyHash('{"projects":[2]}') }), fingerprint(hashes));
});

test("a build from a snapshot has no fingerprint, so the forge publishes a fresh one", () => {
  assert.equal(fingerprint({ ...hashes, origin: undefined }), null);
});
