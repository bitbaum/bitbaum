// The whole studio on one board: every venture the site shows, grouped by its
// stage, each with the one step it takes next. Read from the fleet map, which
// reads each project's own ROADMAP.md — nothing here is typed by hand.
//
// Why it exists (2026-12-14): each product kept a deep roadmap, and no page
// answered "what is the studio pursuing, and where could I step in?". The
// per-product pages answer the first half one product at a time; this answers
// both at once, and ends in a door, because a roadmap a reader cannot act on
// is a status report.

import { readRefs } from "@bitbaum/bip-kit";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const isDone = (status) => /^(done|shipped|delivered|completed|live)$/i.test(String(status ?? "").trim());

function progress(done, total, label) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<div class="progress" role="img" aria-label="${esc(label)}"><span style="width:${pct}%"></span></div>`;
}

/** One venture's roadmap, reduced to what a portfolio board shows. */
export function summarizeVenture(v) {
  const goals = (v.roadmap ?? []).filter((g) => g?.title);
  const steps = goals.flatMap((g) => g.milestones ?? []);
  const done = steps.filter((m) => m?.done).length;
  // The next step: the first open milestone of the first goal still open, in
  // the order the file lists them (order carries priority in every ROADMAP.md).
  let next = null;
  for (const g of goals) {
    if (isDone(g.status)) continue;
    const open = (g.milestones ?? []).find((m) => m?.title && !m.done);
    // `{#id}` links a step to the changelog line that delivered it; it is an
    // anchor, not words (bip-kit), and printed it read "… password {#runner-no-db}".
    if (open) { next = { goal: readRefs(g.title).text, step: readRefs(open.title).text }; break; }
  }
  const source = goals.find((g) => g.source)?.source ?? null;
  return { goals: goals.length, steps: steps.length, done, next, source };
}

/**
 * @param all     ventures as build.mjs makes them (slug, name, what, stage, roadmap, repo)
 * @param stages  overrides.json `stages`, in display order
 */
export function renderPortfolio(all, stages) {
  const order = Object.keys(stages ?? {});
  const rows = all.map((v) => ({ v, s: summarizeVenture(v) }));
  const withRecord = rows.filter((r) => r.s.steps > 0);
  const steps = withRecord.reduce((n, r) => n + r.s.steps, 0);
  const done = withRecord.reduce((n, r) => n + r.s.done, 0);
  const lanes = order
    .map((key) => ({ key, stage: stages[key], items: rows.filter((r) => r.v.stage === key) }))
    .filter((l) => l.items.length);
  const html = lanes.map((l, li) => {
    const cards = l.items.map(({ v, s }) => {
      const next = s.next
        ? `<p class="rm-theme-next"><span class="label">Next step</span> ${esc(s.next.step)} <span class="pf-goal">— ${esc(s.next.goal)}</span></p>`
        : s.steps
          ? `<p class="rm-theme-next"><span class="label">Done</span> Every recorded step is in.</p>`
          : s.goals
            ? `<p class="rm-theme-next"><span class="label">Goals, no steps yet</span> Its roadmap names ${s.goals} ${s.goals === 1 ? "goal" : "goals"} and has not broken them into steps.</p>`
            : `<p class="rm-theme-next"><span class="label">No roadmap yet</span> This project has not published its next steps.</p>`;
      const meter = s.steps
        ? `<div class="rm-theme-meter"><span class="rm-theme-count">${s.done}/${s.steps}</span>${progress(s.done, s.steps, `${s.done} of ${s.steps} steps done across ${s.goals} goals`)}</div>`
        : "";
      const links = [
        `<a class="textlink" href="/${esc(v.slug)}/">${esc(v.name)} in full</a>`,
        s.source ? `<a class="textlink" href="${esc(s.source)}">The record</a>` : "",
        v.repo ? `<a class="textlink" href="${esc(v.repo)}">Code</a>` : "",
      ].filter(Boolean).join(" · ");
      return `        <article class="rm-theme pf-card" id="pf-${esc(v.slug)}">
          <h3 class="rm-theme-title"><a href="/${esc(v.slug)}/">${esc(v.name)}</a></h3>
          ${v.what ? `<p class="rm-theme-summary">${esc(v.what)}</p>` : ""}
          ${meter}
          ${next}
          <p class="pf-links">${links}</p>
        </article>`;
    }).join("\n");
    return `      <div class="lane lane-${li}" role="region" aria-labelledby="pf-lane-${li}">
        <header class="lane-head"><span class="kicker quiet">${esc(l.stage.lede ?? "")}</span><h2 id="pf-lane-${li}" class="lane-title">${esc(l.stage.plural ?? l.stage.title ?? l.key)}</h2><span class="lane-count">${l.items.length} ${l.items.length === 1 ? "project" : "projects"}</span></header>
${cards}
      </div>`;
  }).join("\n");
  return {
    projects: all.length,
    withRecord: withRecord.length,
    steps,
    done,
    html: `    <div class="roadmap-sum"><span class="roadmap-sum-n">${all.length}</span><span class="roadmap-sum-t">projects; ${withRecord.length} publish a roadmap, ${done} of ${steps} of their steps done</span>${progress(done, steps, `${done} of ${steps} steps done`)}</div>
    <div class="board pf-board">
${html}
    </div>`,
  };
}
