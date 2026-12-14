import { test } from "node:test";
import assert from "node:assert/strict";
import { renderPortfolio, summarizeVenture } from "./portfolio.mjs";

const stages = {
  product: { title: "Product", plural: "Products", lede: "Public beta." },
  concept: { title: "Concept", plural: "Concepts", lede: "Built to apply." },
  next: { title: "Not built", plural: "Not built", lede: "Named." },
};

const loki = {
  slug: "loki", name: "Loki", what: "Runs the fleet.", stage: "product", repo: "https://github.com/bitbaum/loki",
  roadmap: [
    { title: "Shipped thing", status: "done", milestones: [{ title: "a", done: true }], source: "https://git.example/loki/ROADMAP.md" },
    { title: "Events, end to end", status: "in progress", milestones: [{ title: "b", done: true }, { title: "Pay the crew {#crew-pay}", done: false }, { title: "c", done: false }] },
    { title: "Later", status: "later", milestones: [{ title: "d", done: false }] },
  ],
};

test("the next step is the first open milestone of the first open goal, in file order", () => {
  const s = summarizeVenture(loki);
  assert.deepEqual(s.next, { goal: "Events, end to end", step: "Pay the crew" });
  assert.equal(s.steps, 5);
  assert.equal(s.done, 2);
  assert.equal(s.source, "https://git.example/loki/ROADMAP.md");
});

test("a goal marked done is skipped even if a step was left unticked", () => {
  const s = summarizeVenture({ roadmap: [{ title: "Old", status: "shipped", milestones: [{ title: "x", done: false }] }, { title: "New", milestones: [{ title: "y", done: false }] }] });
  assert.equal(s.next.step, "y");
});

test("lanes follow the stage order, empty stages are left out, and a project without a roadmap says so", () => {
  const quiet = { slug: "skif", name: "Skif", what: "Sails.", stage: "next", roadmap: [] };
  const sbb = { slug: "sbb", name: "SBB <Fund>", what: "Lost & found.", stage: "concept", roadmap: [] };
  const r = renderPortfolio([quiet, sbb, loki], stages);
  const at = (s) => r.html.indexOf(s);
  assert.ok(at(">Products<") < at(">Concepts<") && at(">Concepts<") < at(">Not built<"));
  assert.equal(r.projects, 3);
  assert.equal(r.withRecord, 1);
  assert.match(r.html, /No roadmap yet/);
  assert.match(r.html, /Pay the crew/);
  assert.match(r.html, /SBB &lt;Fund>/, "names are escaped");
  assert.doesNotMatch(r.html, /<Fund>/);
  assert.match(r.html, /href="\/loki\/"/);
});
