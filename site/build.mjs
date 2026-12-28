#!/usr/bin/env node
// bitbaum.orangecat.ch — the studio's front door, generated.
//
// What the site is FOR: bringing more people into the work. A visitor who has
// met Cato, found a repo, installed a package or read an article should be
// able to see what exists, find the part that concerns them, and take a
// concrete next step — install it, read its source, open a PR, or join the
// studio waitlist. So every page ends in an action, and every claim
// is something that can be checked: a live URL, a public repo, a screenshot a
// machine took, an adopter list derived from real manifests.
//
// What it is NOT: a list anyone types. Ventures come from the fleet map
// (Loki's register: what exists, where it runs, what state it is in), packages
// and their adopters from fleet's derived registry, origin dates from the
// proof register. This repo owns presentation only: overrides.json says the
// stage a venture is at, its field tags, its one line and its story.
//
// Pages: /  /work/  /map/  /<slug>/  /packages/  /studio/  — static HTML in site/dist/,
// served by Caddy's file_server with clean directory URLs.
//
//   node site/build.mjs            fetch the sources, write site/dist/
//   node site/build.mjs --require-fresh  fail if any source must fall back to a snapshot
//   node site/build.mjs --offline  build from the committed snapshots
//   node site/build.mjs --check    exit 1 if site/dist/ is stale
import { bodyHash, fingerprint, mapHash } from "./fingerprint.mjs";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { MARK_HEADER, MARK_FAVICON } from "./brand-mark.mjs";
import { loadPackageRecords } from "./package-records.mjs";
import { createPackagePages } from "./packages-page.mjs";
import { createLoopsPage } from "./loops.mjs";
import { publicMap } from "./public-map.mjs";
import { fig, ART_NAMES } from "./art.mjs";
import { renderRecord } from "./record-html.mjs";
import { renderRoadmap, renderChangelog } from "./records.mjs";
import { renderPortfolio } from "./portfolio.mjs";
import { probeAll, shownStage } from "./live.mjs";
import { PAGE_ART } from "./art-placement.mjs";
import { card, esc, host, pill, slugify } from "./card.mjs";
import { readRefs } from "@bitbaum/bip-kit";
// How each object in a page's ground strip moves (styles.css): gears turn,
// rye and dandelions sway, mushrooms breathe, the tumbleweed rolls through.
// Everything else stands still, as a painting does.
const COLLECTION_MOTION = {
  "gear-l": "turning", "gear-s": "turning reverse",
  "rye-a": "swaying", "rye-b": "swaying slow", "rye-c": "swaying quick",
  // Not the meadow's s2/s3: those place and size its mushrooms, and on a page
  // they pushed the third one off a phone's edge and hid two below 700px.
  "mushroom-1": "shroom", "mushrooms-2": "shroom shroom-2", "mushrooms-3": "shroom shroom-3",
  "dandelion-flower": "swaying slow", "dandelion-clock": "swaying", "dandelion-bare": "swaying quick",
  tumbleweed: "rolling",
};

// ── the cast ────────────────────────────────────────────────────────────────
// site/cast.json names every painted or drawn element once. The register of
// what is where is not typed: each page is searched for each entry's marker,
// so dist/cast.json and docs/CAST.md describe the pages as rendered — and the
// build refuses when an element is on no page or a painting belongs to no
// entry. That is how fifty paintings on forty pages stay accounted for.
const castEntries = () => JSON.parse(readFileSync(join(here, "cast.json"), "utf8")).entries;
function castRegister(files) {
  const CAST = castEntries();
  const pages = {};
  for (const [rel, html] of files) {
    if (!rel.endsWith("index.html")) continue;
    const path = `/${rel.replace(/index\.html$/, "")}`;
    const ids = CAST.filter((e) => html.includes(e.marker)).map((e) => e.id);
    if (ids.length) pages[path] = ids;
  }
  const lost = CAST.filter((e) => !Object.values(pages).some((ids) => ids.includes(e.id)));
  if (lost.length) throw new Error(`cast: on no page — ${lost.map((e) => e.id).join(", ")} (site/cast.json)`);
  const covered = new Set(CAST.flatMap((e) => e.art));
  const orphan = ART_NAMES.filter((n) => !covered.has(n));
  if (orphan.length) throw new Error(`cast: paintings in no entry — ${orphan.join(", ")} (add them to site/cast.json or retire them)`);
  for (const e of CAST) for (const n of e.art) if (!ART_NAMES.includes(n)) throw new Error(`cast: ${e.id} names a painting that does not exist: ${n}`);
  return { entries: CAST, pages };
}
/** docs/CAST.md — the register, readable: what is where, and how it moves. */
function castDoc(register) {
  const byId = Object.fromEntries(register.entries.map((e) => [e.id, e]));
  const where = {};
  for (const [path, ids] of Object.entries(register.pages)) for (const id of ids) (where[id] ??= []).push(path);
  const pageLine = (paths) => (paths.length > 6 ? `${paths.slice(0, 4).join(", ")} and ${paths.length - 4} more pages` : paths.join(", "));
  const rows = register.entries.map((e) => `| ${e.title} | ${e.art.length ? e.art.map((a) => `\`${a}\``).join(" ") : "drawn"} | ${e.layer} | ${e.motion} | ${e.phone} | ${pageLine(where[e.id] ?? [])} |`);
  const perPage = Object.entries(register.pages).sort(([a], [b]) => a.localeCompare(b)).map(([path, ids]) => `- **${path}** — ${ids.map((id) => byId[id].title.split(/[,:—]/)[0].trim()).join(" · ")}`);
  return `# The cast — what is where

Generated by \`node site/build.mjs\` from \`site/cast.json\` and the pages as rendered; do not edit by hand. \`node site/check-cast.mjs <url>\` opens every page at phone and desk width and proves each element is there, loaded and sized. The build fails if an element is on no page or a painting in \`site/art/index.json\` belongs to no entry — nothing can be lost quietly.

## Every element

| Element | Paintings | Layer | How it moves | On phones | Pages |
|---|---|---|---|---|---|
${rows.join("\n")}

## Every page

${perPage.join("\n")}
`;
}
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, "dist");
const args = new Set(process.argv.slice(2));
const packagesSha = process.env.FLEET_PACKAGES_SHA;
if (packagesSha && !/^[a-f0-9]{40}$/i.test(packagesSha)) {
  throw new Error("FLEET_PACKAGES_SHA must be a full 40-character Git commit SHA");
}
const packagesUrl = process.env.FLEET_PACKAGES_URL ?? (packagesSha
  ? `https://raw.githubusercontent.com/bitbaum/fleet/${packagesSha}/registers/packages.json`
  : "https://raw.githubusercontent.com/bitbaum/fleet/main/registers/packages.json");

const SOURCES = {
  map: [process.env.FLEET_MAP_URL ?? "https://loki.orangecat.ch/api/fleet/map", "map.snapshot.json", "fleet map"],
  packages: [packagesUrl, "packages.snapshot.json", "package registry"],
  origin: [process.env.FLEET_ORIGIN_URL ?? "https://raw.githubusercontent.com/bitbaum/fleet/main/registers/origin.json", "origin.snapshot.json", "origin register"],
  readings: [process.env.FLEET_READINGS_URL ?? "https://raw.githubusercontent.com/bitbaum/fleet/main/registers/readings.json", "readings.snapshot.json", "fleet readings"],
};
const SITE = "https://bitbaum.orangecat.ch";
const GITHUB = "https://github.com/bitbaum";
const CONTRIBUTING = "https://github.com/bitbaum/.github/blob/main/CONTRIBUTING.md";
const HIRE = "/hire/";
const COURSE = JSON.parse(readFileSync(join(here, "course", "course.json"), "utf8"));
const PORTAL_SCRIPT = '<script type="module" src="/portal.js"></script>';
const PRIVATE_SCRIPT = '<script type="module" src="/private.js"></script>';
// The one place "build it yourself" leads: Loki's free brief. Every door on
// the site uses this, so the free tool is never three different addresses.
const LOKI_START = "https://loki.orangecat.ch/commission";
// Where an approved builder who connected an account opens their application
// without the private link. It is Loki's page: accounts live there, not here.
const BUILDER_SIGN_IN = "https://loki.orangecat.ch/studio/partner";

const ARTICLES = "https://orangecat.ch/articles";

// The hash of each source as served, for dist/sources.json (fingerprint.mjs).
// A source read from its snapshot has none, so its build has no fingerprint.
const sourceHashes = {};
async function fetchOrSnapshot([url, file, what], name) {
  const snapshot = join(here, file);
  if (!args.has("--offline")) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const text = await res.text();
        const json = JSON.parse(text);
        if (name) sourceHashes[name] = name === "map" ? mapHash(text) : bodyHash(text);
        writeFileSync(snapshot, JSON.stringify(json, null, 2) + "\n");
        return json;
      }
      if (args.has("--require-fresh")) throw new Error(`${what} answered ${res.status}; --require-fresh forbids publishing from a snapshot`);
      console.error(`${what} answered ${res.status}; using snapshot`);
    } catch (e) {
      if (args.has("--require-fresh")) throw new Error(`${what} could not be fetched; --require-fresh forbids publishing from a snapshot: ${e?.message ?? e}`);
      console.error(`${what} unreachable (${e?.message ?? e}); using snapshot`);
    }
  }
  // A missing source must not silently produce a page with nothing on it.
  if (!existsSync(snapshot)) throw new Error(`no ${what} and no snapshot — cannot build`);
  return JSON.parse(readFileSync(snapshot, "utf8"));
}

// ── helpers ─────────────────────────────────────────────────────────────────
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthYear = (iso) => (iso ? `${MONTHS[new Date(iso).getUTCMonth()]} ${new Date(iso).getUTCFullYear()}` : "");
const MARK = MARK_HEADER();
const ARROW = `<span class="arrow" aria-hidden="true">&rarr;</span>`;
const LOKI_FEEDBACK = JSON.parse(readFileSync(join(here, "loki-feedback.json"), "utf8"));
if (!/^https:\/\//.test(LOKI_FEEDBACK.origin) || !/^fcw_[a-f0-9]{32}$/.test(LOKI_FEEDBACK.token)) {
  throw new Error("site/loki-feedback.json must contain an HTTPS Loki origin and public widget token");
}
// The pictures are drawn, not photographed: every full-screen section holds
// a scene from site/scenes.mjs, each about what its section says. Stock photos
// said nothing about building systems; a tree that is a neuron does.
const SCENES = ["neuron", "rings", "mycelium"];

/**
 * A full-screen section: one drawn scene, one statement, one way forward. The
 * text sits bottom-left where the scrim is darkest, so it stays readable
 * whatever the scene is doing and whatever theme the reader chose. `under`
 * slides the first section beneath the header.
 */
function fullBleed({ scene, id, under = false, strong = false, body, cast }) {
  const life = SCENE_LIFE[cast ?? scene] ?? "";
  if (!SCENES.includes(scene)) throw new Error(`scene ${scene} is not one of ${SCENES.join(", ")} (site/scenes.mjs)`);
  return `    <section class="bleed bleed-scene${under ? " bleed-under" : ""}"${id ? ` id="${esc(id)}"` : ""}${under ? " data-lodge" : ""}>
      <div class="scene-world">
      <canvas class="scene-canvas" data-scene="${scene}" aria-hidden="true"></canvas>${life ? `\n${life}` : ""}
      </div>
      <div class="bleed-scrim${strong ? " strong" : ""}" aria-hidden="true"></div>
      <div class="wrap bleed-body">
${body}
      </div>
    </section>`;
}

// What lives in each scene. Few figures per screen, each with room around it:
// the partners' meadow belongs to the herd and what fruits from the network —
// the deer, Heidi's cow and Diplodoctor's diplodocus (both doors), mushrooms,
// a fern unrolling, and something vast passing in the fog behind. A dream of a past that never happened.
const SCENE_LIFE = {
  // Links sit in the scene, so this container is not aria-hidden; the two
  // doors carry their own labels and the rest is decorative.
  // The home meadow is the herd's: the two doors and one cluster of
  // mushrooms. The partners page has its own cast, so no screen is crowded.
  // The home meadow is the grove alone: trees in depth, their network and its
  // mushrooms. Heidi's cow and Diplodoctor's diplodocus live on their own pages.
  mycelium: ``,
  partners: `      <div class="horizon-life">${fig("fog-giant", "in-fog")}${fig("deer", "deer-deep")}</div>
      <div class="foreground" aria-hidden="true">${fig("fiddlehead")}${fig("fern")}</div>`,
};

// The hero's far horizon, small in the haze: a La Mancha windmill turning its
// sails, and Don Quixote on Rocinante with his lance levelled at it, Sancho
// behind on his donkey.
const HORIZON_LIFE = `      <div class="horizon-life" aria-hidden="true"><span class="riders">${fig("sancho")}${fig("quixote")}</span><span class="fig windmill">${fig("windmill-tower", "wm-tower")}${fig("windmill-sails", "wm-sails")}</span></div>`;

// The White Rabbit, late, by the burrow in the Lodge floor.
const RABBIT = `      <div class="rabbit" aria-hidden="true"><div class="rabbit-hop">${fig("rabbit")}</div></div>`;
const DRAGONFLY = `<div class="dragonfly" hidden aria-hidden="true">${fig("dragonfly")}</div>`;

/**
 * The home hero, through the looking-glass: no photograph, a tree drawn live
 * as one line (site/scenes.mjs) over its disobedient reflection, the Lodge
 * floor, a clock that runs backwards, and the headline written again in the
 * glass — the way Carroll printed Jabberwocky. Everything but the copy is
 * aria-hidden decoration; without JavaScript the floor and copy still stand.
 */
function glassHero({ kicker, lines, lede, actions, burrowTo = ["/work/"] }) {
  const text = lines.join("<br>");
  return `    <section class="bleed bleed-under bleed-lodge glass" data-lodge>
      <div class="scene-world" data-cat-perch>
      <div class="lodge-floor" aria-hidden="true"></div>
      <canvas class="scene-canvas" data-scene="neuron" aria-hidden="true"></canvas>
      <div class="glass-horizon" aria-hidden="true"></div>
${HORIZON_LIFE}
      <div class="floor-plane"><a class="burrow" href="/work/" data-to="${esc(burrowTo.join(" "))}" aria-label="Follow the white rabbit — somewhere on this site" data-label="Follow the white rabbit &rarr;"><span class="burrow-mouth" aria-hidden="true"><svg viewBox="0 0 100 100"><path d="${SPIRAL}"/></svg></span></a></div>
${RABBIT}
${WHALE}
      ${DRAGONFLY}
      </div>
      <div class="wrap bleed-body">
        <div class="bleed-copy rise">
          <span class="kicker">${kicker}</span>
          <div class="glass-title">
            <h1 class="headline-caps">${text}</h1>
          </div>
          <p class="bleed-lede">${lede}</p>
          <div class="bleed-actions">
${actions}
          </div>
        </div>
      </div>
    </section>`;
}

// Loki's spiral, used as the rabbit hole between chapters. An Archimedean
// spiral from the rim inwards, generated rather than pasted so it stays one line.
const SPIRAL = (() => {
  const pts = [];
  for (let th = 0; th <= Math.PI * 2 * 4.25; th += 0.12) {
    const r = 46 * (1 - th / (Math.PI * 2 * 4.6));
    pts.push(`${(50 + r * Math.cos(th - Math.PI / 2)).toFixed(2)} ${(50 + r * Math.sin(th - Math.PI / 2)).toFixed(2)}`);
  }
  return `M${pts.join(" L")}`;
})();
// The cat: OrangeCat's, very small and very round, with its tail curled into
// Loki's spiral. lodge.mjs chooses where it sits (in the tree it is the
// Cheshire cat); it is a real link to OrangeCat's page.
const CAT = `  <a class="cat" href="/orangecat/" hidden aria-label="OrangeCat" data-label="OrangeCat &rarr;">${fig("cat")}</a>`;

// The egg the fox hatches from, and the fox. lodge.mjs runs the hatching; the
// bottom half of the shell stays where it was.
const EGG = `  <div class="egg" hidden aria-hidden="true">${fig("egg", "egg-whole")}${fig("egg-bottom", "egg-half")}${fig("egg-top", "egg-cap")}</div>`;
const FOX = `  <div class="fox" hidden aria-hidden="true">${fig("fox", "fox-run")}${fig("kit", "fox-kit")}</div>`;

// Now and then a whale swims across the sky, and in fog something vast
// passes behind the page. Fixed to the sky, behind every word.
const SKY_LIFE = `  <div class="sky-life" aria-hidden="true"><div class="fog-walker" hidden>${fig("fog-neck")}</div></div>`;
// The whale belongs to the first sky only: it crosses the hero, now and then,
// and is gone when the reader moves on.
const WHALE = `      <div class="whale" hidden aria-hidden="true">${fig("whale")}</div>`;

// Each inner page has one story on its stage — never more — chosen by its
// address so it is always the same there: the fox hatching, the owl, the
// white horse, the snail, the moth, the scarab rolling the sun. Spread across
// pages, the whole cast is on the site without any one page being crowded.
const STORIES = {
  fox: () => `${EGG}\n${FOX}`,
  owl: () => `  <div class="guest guest-owl" hidden aria-hidden="true"><span class="owl-perch">${fig("owl")}</span><span class="owl-flying" hidden>${fig("owl-fly")}</span></div>`,
  horse: () => `  <div class="guest guest-horse" hidden aria-hidden="true"><span class="horse-stand">${fig("horse")}</span><span class="horse-gallop" hidden>${fig("horse-run")}</span></div>`,
  unicorn: () => `  <div class="guest guest-unicorn" hidden aria-hidden="true">${fig("unicorn")}</div>`,
  snail: () => `  <div class="guest guest-snail" hidden aria-hidden="true">${fig("snail")}</div>`,
  moth: () => `  <div class="guest guest-moth" hidden aria-hidden="true">${fig("moth")}</div>`,
  ...(ART_NAMES.includes("scarab") ? { scarab: () => `  <div class="guest guest-scarab" hidden aria-hidden="true"><span class="scarab">${fig("scarab")}</span><span class="sunball">${fig("sunball")}</span></div>` } : {}),
};
// Each project page has its own small avatar, chosen for what the project is.
// kind: "stand" (on the floor, alive through its mesh), "flutter" (hovers,
// drawn to the pointer), "drift" (crosses the stage's sky), or a story above.
const AVATARS = {
  "/heidi/": ["stand", "cow"],                 // Swiss German: a Swiss cow
  "/diplodoctor/": ["stand", "diplodocus"],    // its name
  "/orangecat/": ["stand", "cat"],             // its name
  "/datacat/": ["stand", "cat"],
  "/loki/": ["story", "fox"],                  // the trickster, hatching
  "/solon/": ["story", "owl"],                 // wisdom, for deciding together
  "/causius/": ["story", "owl"],               // law
  "/evig/": ["story", "unicorn"],              // evig: forever
  "/petvity/": ["stand", "kit"],               // pets
  "/substrata/": ["story", "moth"],            // drawn to the light of progress
  "/surf-your-life/": ["drift", "whale"],      // breath, and calm
  "/skif/": ["story", "horse"],                // a guardian
  "/botsmann/": ["story", "horse"],
  "/sbb-fundbuero/": ["stand", "rabbit"],      // late, and still looking
  "/camille-boulangerie/": ["flutter", "hummingbird"],  // nectar, for a bakery
  "/revamp-info/": ["stand", "elephant"],      // Hirnli, the brain; an elephant never forgets
  "/studio/": ["story", "scarab"],
  "/builders/": ["story", "horse"],
  "/hire/": ["story", "owl"],
  // Their old homes were client pilots, which are not shown until the client
  // agrees (Loki: docs/architecture/client-work-consent.md).
  "/roadmap/": ["stand", "deer"],
  "/changelog/": ["flutter", "dragonfly"],
  "/packages/": ["story", "owl"],
};
function story(path) {
  if (path === "/work/") return STORIES.fox();
  const a = AVATARS[path];
  if (a && a[0] === "story" && STORIES[a[1]]) return STORIES[a[1]]();
  if (a) return `  <div class="guest guest-${a[0]} guest-art-${a[1]}" hidden aria-hidden="true">${fig(a[1])}</div>`;
  const names = Object.keys(STORIES);
  const h = [...path].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 17);
  return STORIES[names[h % names.length]]();
}

// Which widget modes this site asks for. Chat is opt-in per embed (Loki's
// widget/surface-modes.ts) and it is the one the homepage's Ask box opens.
if (!/^(report|chat|watch)(,(report|chat|watch))*$/.test(LOKI_FEEDBACK.modes ?? "")) {
  throw new Error("site/loki-feedback.json must list the widget modes, e.g. \"chat,report\"");
}

// ── the ventures: register facts + presentation + what they are built from ──
export function ventures(map, cfg, origin, packages, live = {}) {
  const byRepo = new Map((origin?.repos ?? []).map((r) => [r.repo.split("/")[1], r]));
  const alias = cfg.adopterAliases ?? {};
  // Invert the registry: which packages does each venture use? The registry
  // names adopters by repository, so an alias map carries the few that differ.
  const uses = new Map();
  for (const p of packages?.packages ?? []) {
    for (const a of p.adopterNames ?? []) {
      const slug = alias[a] ?? a;
      if (!uses.has(slug)) uses.set(slug, []);
      uses.get(slug).push(p.slug);
    }
  }
  const out = [];
  const seen = new Set();
  const build = (o, p = {}) => {
    const repoName = p.urls?.repo ? p.urls.repo.split("/").pop() : null;
    const org = repoName ? byRepo.get(repoName) : null;
    const url = o.url ?? p.urls?.live ?? null;
    const slug = o.slug ?? p.slug;
    // Whether the address answered at build time (live.mjs); null when it
    // was not asked. Raises a stale "not built", never lowers anything.
    const running = url && live[url] ? live[url].running : null;
    return {
      slug,
      name: o.name ?? p.name ?? slug,
      what: o.what,
      homeLine: o.homeLine ?? null,
      story: o.story ?? "",
      stage: shownStage(o.stage, running),
      stageTyped: o.stage,
      running,
      tags: o.tags ?? [],
      pillar: o.pillar ?? null,
      pillarRole: o.pillarRole ?? null,
      stack: o.stack ?? null,
      // Who built it, when it was not the studio. Every project so far is the
      // studio's, and "by bitbaum studio" under all seventeen tiles of the
      // studio's own site said nothing seventeen times; a partner's work
      // carries the partner's name, so the portfolio still shows who built what.
      builtBy: o.builtBy ?? null,
      // What the product is FOR, from its Loki profile (the SSOT, edited where
      // the product is built) — so the page grows as the product does. An
      // editorial override wins where the profile has fallen behind.
      identity: { ...(p.identity ?? {}), ...(o.identity ?? {}) },
      // A `{#id}` on a roadmap step links it to the changelog line that
      // delivered it (bip-kit). It is an anchor, not words: Diplodoctor's page
      // printed "Read a lab report and say what it means {#read}".
      roadmap: (p.roadmap ?? []).filter((r) => r?.title).map((r) => ({ ...r, title: readRefs(r.title).text })),
      for: o.for ?? null,
      order: o.order ?? 99,
      status: p.status ?? (url ? "live" : ""),
      url,
      repo: p.urls?.repo ?? o.repo ?? null,
      since: org?.firstCommit?.date ?? p.since ?? null,
      // Only a screenshot that was really taken: a capture that failed in
      // shots.mjs must not leave the page pointing at an image that is not there.
      shot: o.shot !== false && Boolean(url) && existsSync(join(here, "dist", "shots", `${slug}.jpg`)),
      uses: (uses.get(slug) ?? []).sort(),
      // Where else this project exists. The fleet map has carried these two
      // since it was published and this generator discarded them, so "which
      // projects have a profile where" was a question only the raw JSON could
      // answer. Loki is deliberately not here: every project on the map is a
      // Loki project by construction (35 of 35) and its project pages need a
      // session — a column that is always true and never clickable tells a
      // reader nothing.
      profiles: {
        orangecat: p.urls?.orangecat ?? null,
        solon: p.urls?.solon ?? null,
      },
    };
  };
  for (const p of map.projects ?? []) {
    const o = cfg.overrides?.[p.slug];
    if (!o?.what || !o.stage) continue;
    seen.add(p.slug);
    out.push(build({ ...o, slug: p.slug }, p));
  }
  for (const x of cfg.extras ?? []) {
    if (seen.has(x.slug) || !x.what || !x.stage) continue;
    out.push(build(x));
  }
  // The stage order is owned by overrides.json alongside its labels, filters
  // and definitions. The pager follows the same sequence as the work grid.
  const stageRank = new Map(Object.keys(cfg.stages ?? {}).map((stage, index) => [stage, index]));
  return out.sort((a, b) => (stageRank.get(a.stage) ?? Number.MAX_SAFE_INTEGER) - (stageRank.get(b.stage) ?? Number.MAX_SAFE_INTEGER) || a.order - b.order || a.name.localeCompare(b.name));
}

// ── page chrome ─────────────────────────────────────────────────────────────
/**
 * Where next, on every content page: the three doors a visitor came for,
 * at the foot of the page where they have just finished reading. A page that
 * already carries its own doors (the home page, hire, the venture pages'
 * prev/next) is left alone.
 */
// Pages that are one person's: the owner's private projects and a portal that
// opens a private request. They work by link; a search engine has no reason
// to list them, and the sitemap used to hand them over.
const UNLISTED = ["/private/", "/portal/", "/partners/", "/404.html"];
const DOORS_ON = ["/work/", "/builders/", "/studio/", "/academy/", "/packages/", "/map/", "/roadmap/", "/changelog/"];
// The builders page and the course are read by builders: their next step is
// the application, not "Start a project".
const BUILDER_PAGES = ["/builders/", "/academy/"];
function doors(path) {
  const here = (p) => (p === path ? "" : p);
  const first = BUILDER_PAGES.includes(path) ? ["/builders/#join", "Apply as a builder", true] : ["/#start", "Start a project", true];
  const items = [
    first,
    [here("/work/") && "/work/", "See the work", false],
    ["/#ask", "Ask the Cat or Loki", false],
  ].filter(([h]) => h);
  return `    <nav class="record-doors wrap" aria-label="Where next">${items.map(([h, t, accent]) => `<a class="${accent ? "btn-frame-accent" : "btn-frame"}" href="${h}">${t}${accent ? ` ${ARROW}` : ""}</a>`).join("")}</nav>\n`;
}

function shell({ title, description, path, body, nav, script, image }) {
  // The doors go in before the page's closing </main>, wherever that is: a
  // page that ends with a script after it (/packages/) used to lose them.
  if (DOORS_ON.includes(path) && !body.includes('aria-label="Where next"')) {
    const end = body.lastIndexOf("</main>");
    if (end < 0) throw new Error(`${path} has no </main> to put its doors before`);
    body = `${body.slice(0, end).replace(/\s*$/, "")}\n${doors(path)}  ${body.slice(end)}`;
  }
  // Guests get a stage of their own after the opening section. Text can grow,
  // fonts can enlarge, and a phone can rotate without a creature sitting on it.
  if (path !== "/") {
    const guest = story(path).replace(/(<div class="guest[^"]*") hidden/g, "$1");
    body = body.replace("</section>", `</section>\n    <div class="art-stage" data-art-stage aria-hidden="true"><div class="art-ground"></div>${guest}</div>`);
  }
  const collection = PAGE_ART[path];
  if (collection) {
    body = body.replace("</main>", `    <div class="wrap art-collection" aria-hidden="true" data-art-collection>${collection.map((name) => `<div class="art-object${COLLECTION_MOTION[name] ? ` ${COLLECTION_MOTION[name]}` : ""}">${fig(name)}</div>`).join("")}</div>\n  </main>`);
  }
  // A link to this site is how almost anyone arrives, so the card a share
  // renders is part of the page: a venture shows its own screenshot, every
  // other page the studio card (site/og.mjs).
  const ogImage = `${SITE}${image ?? "/og/studio.png"}`;
  // The header carries four destinations and one action; everything else is
  // in the menu (phones) and the footer. Solon's pattern, which reads well:
  // six links wrapped onto two rows made the phone header 164px tall.
  // Three destinations and one action, as on Solon. A visitor comes to get
  // something built; "Start a project" is where every path begins.
  // One word per destination, and the same word in the header, the menu and
  // the footer: "Studio" is where the studio is hired, "About" is what it is.
  const items = [
    ["/work/", "Work"],
    ["/builders/", "Builders"],
    ["/packages/", "Packages"],
    [HIRE, "Studio"],
  ];
  const cur = (href) => (nav === href ? ' aria-current="page"' : "");
  const themeSwitch = `<div class="theme" role="group" aria-label="Colour theme">
        <button type="button" data-set-theme="light" title="Light" aria-label="Light">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.4"/><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.3 5.3l1.9 1.9M16.8 16.8l1.9 1.9M18.7 5.3l-1.9 1.9M7.2 16.8l-1.9 1.9"/></svg>
        </button>
        <button type="button" data-set-theme="auto" title="Local time — day or night where you are" aria-label="Local time: day or night where you are">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="M12 3.4a8.6 8.6 0 0 1 0 17.2z" fill="currentColor"/><path d="M12 7.2V12l3 2"/></svg>
        </button>
        <button type="button" data-set-theme="dark" title="Dark" aria-label="Dark">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.3A8.6 8.6 0 1 1 9.7 3.5a6.9 6.9 0 0 0 10.8 10.8z"/></svg>
        </button>
      </div>`;
  // One button for the weather: each press turns it — clear, fog, rain, snow
  // — and the icon shows the weather now. sky.mjs does the rest.
  const weatherSwitch = `<button type="button" class="weather-switch" data-weather-cycle aria-label="Change the weather" title="Change the weather">
        <svg class="w-clear" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/></svg>
        <svg class="w-clouds" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 18.5a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 16.6 9a3.9 3.9 0 0 1 .9 7.7z"/></svg>
        <svg class="w-wind" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h11.5a2.5 2.5 0 1 0-2.5-2.5M3 14h15.5a2.5 2.5 0 1 1-2.5 2.5M3 19h7"/></svg>
        <svg class="w-mist" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5h13M6 12h15M3 15.5h12M7 19h10"/></svg>
        <svg class="w-rain" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14.5a4.5 4.5 0 1 1 1.3-8.8A5.5 5.5 0 0 1 18.8 8a3.3 3.3 0 0 1-.8 6.5z"/><path d="M8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/></svg>
        <svg class="w-snow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6.8l2.5-2.3M9.5 19.5 12 17.2l2.5 2.3"/></svg>
      </button>`;
  // One map of the site, rendered twice: as the phone menu and as the footer.
  // Two hand-kept lists drift; this cannot.
  const sections = [
    // The first group opens with the header's own four, in the header's order,
    // so the phone menu and the desk header are one list.
    ["Explore", [["/work/", "Work"], ["/builders/", "Builders"], ["/packages/", "Packages"], ["/map/", "The map"], ["/studio/", "About bitbaum"], ["/roadmap/", "Roadmap"], ["/changelog/", "Changelog"], [ARTICLES, "Writing ↗"]]],
    ["Builders", [["/builders/#join", "Become a builder"], ["/builders/#builders", "Find a builder"], ["/academy/", "Systems design course"], ["/portal/", "Open your application or request"], [BUILDER_SIGN_IN, "Builder sign-in ↗"], [GITHUB, "GitHub ↗"], [CONTRIBUTING, "Contributing ↗"]]],
    ["The studio", [[HIRE, "Hire the studio"], [`${HIRE}#waitlist`, "Join the waitlist"], [LOKI_START, "Build it yourself (free Loki) ↗"]]],
  ];
  const sectionLinks = (links) =>
    links.map(([href, t]) => `<a href="${esc(href)}"${cur(href)}${href.startsWith("http") ? ' rel="noopener"' : ""}>${esc(t)}</a>`).join("\n          ");
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "bitbaum",
    url: SITE,
    address: { "@type": "PostalAddress", addressLocality: "Zürich", addressCountry: "CH" },
    sameAs: [GITHUB],
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<script>
// No page ever shows a broken picture. An image that fails to load is
// fetched once more; if it fails again its figure is hidden, so a visitor
// sees the sky where it stood rather than a browser's broken-image icon.
addEventListener("error", function (e) {
  var t = e.target;
  if (!t || t.tagName !== "IMG") return;
  if (!t.dataset.retried) { t.dataset.retried = "1"; var u = t.src.split("?")[0]; setTimeout(function () { t.src = u + "?r=" + Date.now(); }, 800); return; }
  (t.closest(".fig, .puppet, .guest, .art-object, .rabbit, .whale, .dragonfly, .hummingbird, .walker") || t).style.visibility = "hidden";
}, true);
</script>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">${UNLISTED.includes(path) ? `\n<meta name="robots" content="noindex">` : ""}
<link rel="canonical" href="${SITE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:site_name" content="bitbaum">
<meta property="og:type" content="website">
<meta property="og:image" content="${ogImage}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${ogImage}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<script type="application/ld+json">${jsonLd}<\/script>
<script>
  // Tiny FOUC guard only — theme UI lives in /theme.mjs.
  (function () {
    try {
      // "auto" (local time) is the default: night while the sun is down where
      // the reader is. The same sum as theme.mjs, kept tiny.
      var saved = localStorage.getItem("theme") || "auto";
      if (saved === "system") saved = "auto";
      var d = new Date(), lat = 47, lng = -d.getTimezoneOffset() / 4, g = JSON.parse(localStorage.getItem("bb-geo") || "null");
      if (g) { lat = g.lat; lng = g.lng; }
      var r = Math.PI / 180, day = (d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5, dec = -23.44 * Math.cos(2 * Math.PI / 365 * (day + 10));
      var h = 15 * (d.getUTCHours() + d.getUTCMinutes() / 60 + lng / 15 - 12);
      var sun = Math.asin(Math.sin(lat * r) * Math.sin(dec * r) + Math.cos(lat * r) * Math.cos(dec * r) * Math.cos(h * r)) / r;
      var dark = saved === "dark" || (saved === "auto" && sun < -3);
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.dataset.theme = saved;
    } catch (e) {
      document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
    }
  })();
<\/script>
<link rel="icon" href="/logo-mark.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/tokens.css">
<link rel="stylesheet" href="/styles.css">
<noscript><style>.menu-btn[data-menu-toggle] { display: none; }</style></noscript>
</head>
<body>
  <canvas class="sky" aria-hidden="true"></canvas>
${SKY_LIFE}
  <svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><filter id="ripple"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.09" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="22"/></filter><filter id="ripple-soft"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.12" numOctaves="1" seed="3"/><feDisplacementMap in="SourceGraphic" scale="6"/></filter></svg>
  <a class="skip" href="#main">Skip to content</a>
  <header class="top" data-header>
    <div class="wrap">
      <a class="mark" href="/">${MARK}bitbaum</a>
      <nav class="top-links" aria-label="Site">
${items.map(([href, t]) => `        <a href="${href}"${cur(href)}>${t}</a>`).join("\n")}
      </nav>
      <a class="btn-frame top-cta" href="${path === HIRE ? "#waitlist" : "/#start"}">Start a project ${ARROW}</a>
      <button type="button" class="menu-btn" aria-expanded="false" aria-controls="site-menu" aria-label="Open menu" data-menu-toggle>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path class="menu-open" d="M4 7h16M4 12h16M4 17h16"/><path class="menu-close" d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <noscript><a class="menu-btn menu-fallback" href="#site-map" aria-label="Menu: the site map at the foot of the page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></a></noscript>
    </div>
  </header>
${body}
  <footer id="site-map">
    <div class="wrap">
      <div class="foot-cols">
        <div class="foot-brand">
          <a class="mark" href="/">${MARK}bitbaum</a>
          <p>A studio in Zürich, and a place for builders who work with agents. Agents do the typing; a person owns the judgement.</p>
          ${themeSwitch}
          ${weatherSwitch}
        </div>
${sections.map(([title, links]) => `        <nav aria-label="${esc(title)}">
          <p class="label">${esc(title)}</p>
          ${sectionLinks(links)}
        </nav>`).join("\n")}
      </div>
      <p class="foot-note">bitbaum is built in Zürich, in the open.</p>
    </div>
  </footer>
  <div class="site-menu" id="site-menu" hidden>
    <div class="wrap">
      <div class="menu-actions">
        <a class="btn primary" href="/#start">Start a project ${ARROW}</a>
        <a class="btn secondary" href="/builders/">Become a builder</a>
      </div>
${sections.map(([title, links]) => `      <nav aria-label="${esc(title)}">
        <p class="label">${esc(title)}</p>
        ${sectionLinks(links)}
      </nav>`).join("\n")}
      <div class="menu-theme"><span class="label">Theme and weather</span>${themeSwitch}${weatherSwitch}</div>
    </div>
  </div>
  <script type="module" src="/theme.mjs"><\/script>
  <script type="module" src="/nav.mjs"><\/script>
${CAT}
  <script type="module" src="/sky.mjs"><\/script>
  <script type="module" src="/lodge.mjs"><\/script>
  <script type="module" src="/warp.mjs"><\/script>
${script ?? ""}${body.includes("data-scene") ? `\n  <script type="module" src="/scenes.mjs"><\/script>\n  <script type="module" src="/creatures.mjs"><\/script>` : ""}
${path === "/portal/" ? "" : `  <script src="${esc(LOKI_FEEDBACK.origin)}/widget.js" data-fc-project="${esc(LOKI_FEEDBACK.token)}" data-fc-modes="${esc(LOKI_FEEDBACK.modes)}" async><\/script>`}
</body>
</html>
`;
}

// ── cards: the one tile lives in card.mjs (shared with the private page) ──

const { pkgCard, packagesPage, packagePage, shownPackages } = createPackagePages({ esc, shell });
const loopsPage = createLoopsPage({ esc, shell, pill, ARROW });

// ── the work: one grid, two facets ──────────────────────────────────────────
//
// Four sections by commercial honesty was the right TRUTH and the wrong
// NAVIGATION: someone looking for health tools had to read all four. So the
// stage becomes a facet rather than a heading — the honesty survives as a
// definition under the filter and as a pill on every card — and the field
// becomes a second facet. Without JavaScript every card is visible, which is
// the correct fallback for a list.
function workSection(all, cfg) {
  const stages = Object.entries(cfg.stages ?? {}).filter(([k]) => all.some((v) => v.stage === k));
  const tags = (cfg.tagOrder ?? []).filter((t) => all.some((v) => v.tags.includes(t)));
  const chip = (facet, value, label, n, title) =>
    `<button type="button" class="chip" data-facet="${facet}" data-value="${esc(value)}" aria-pressed="false"${title ? ` title="${esc(title)}"` : ""}>${esc(label)}<span class="chip-n">${n}</span></button>`;
  // Vertical filters beside the grid: the projects are the page, the filters
  // are a tool beside them — not two rows of chips and a legend stacked on top
  // of the first card. On a phone the same panel folds shut above the grid.
  return `    <section class="section work-section" id="work">
      <div class="wrap work-layout">
        <aside class="work-side" aria-label="Filter the work">
          <details class="work-filters-box" id="work-filters-box">
            <summary class="work-filters-summary">Filter the work</summary>
            <div class="filters" id="work-filters" hidden>
              <label class="filter-search">Search<input id="work-search" type="search" placeholder="Product, purpose or address" autocomplete="off"></label>
              <div class="filter-group"><span class="label">Stage</span><div class="chips vertical">
${stages.map(([k, st]) => `                ${chip("stage", k, st.plural, all.filter((v) => v.stage === k).length, st.lede)}`).join("\n")}
              </div></div>
              <div class="filter-group"><span class="label">Field</span><div class="chips vertical">
${tags.map((t) => `                ${chip("field", slugify(t), t, all.filter((v) => v.tags.includes(t)).length)}`).join("\n")}
              </div></div>
              <label class="filter-sort">Sort by<select id="work-sort"><option value="studio">Studio order</option><option value="name">Name</option><option value="newest">Newest</option></select></label>
              <button type="button" class="clear" id="clear-filters" hidden>Clear filters</button>
              <details class="stage-help"><summary>What the stages mean</summary>
                <dl class="legend">
${stages.map(([, st]) => `                  <div><dt>${esc(st.plural)}</dt><dd>${esc(st.lede)}</dd></div>`).join("\n")}
                </dl>
              </details>
            </div>
          </details>
        </aside>
        <div class="work-main">
          <p class="work-count"><span id="work-count">${all.length} of ${all.length}</span> projects</p>
          <div class="grid work-grid" id="work-grid">
${all.map((v) => card(v, { filterable: true })).join("\n")}
          </div>
          <p class="empty" id="work-empty" hidden>Nothing at that intersection yet. <button type="button" class="linkish" data-clear>Clear the filter</button> to see everything.</p>
          <p class="private-door"><a class="textlink" href="/private/">Work that is not public yet — for the studio owner ${ARROW}</a></p>
        </div>
      </div>
    </section>`;
}

const FILTER_SCRIPT = `  <script type="module" src="/work-filter.mjs"></script>`;
// The site's chat (site/chat/chat.tsx): @bitbaum/chatkit, bundled once into
// /chat.js and mounted wherever a page renders chatMount(). The fleet's one
// chat — mic, 16px, stop, retry, who is speaking — instead of forms.
// The chat (React + chatkit, ~250 KB) is the heaviest thing on the page and
// sits at its foot, so it never competes with the first paint: it loads when
// the reader comes within a screen or two of it, or once the page is idle.
const CHAT_SCRIPT = `  <script>
    (function () {
      var done = false;
      function load() {
        if (done) return; done = true;
        var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/chatkit.css"; document.head.appendChild(l);
        var s = document.createElement("script"); s.type = "module"; s.src = "/chat.js";
        // The box's own words say "needs JavaScript". When JavaScript is on and
        // the script did not arrive, say that instead, with a way to try again.
        s.onerror = function () {
          document.querySelectorAll("[data-chat],[data-intake]").forEach(function (m) {
            m.innerHTML = '<p class="caption">This box did not load. <button type="button" class="linkish" data-chat-retry>Try again</button></p>';
            m.querySelector("[data-chat-retry]").addEventListener("click", function () { location.reload(); });
          });
        };
        document.body.appendChild(s);
      }
      var el = document.querySelector("[data-chat],[data-intake]");
      if (el && "IntersectionObserver" in window) new IntersectionObserver(function (e, io) { if (e[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: "1200px 0px" }).observe(el);
      addEventListener("load", function () { (window.requestIdleCallback || setTimeout)(load, { timeout: 4000 }); });
    })();
  <\/script>`;

/**
 * "The studio is at capacity — build it yourself." The same three products the
 * studio builds with, offered to the visitor: build with Loki, earn with
 * OrangeCat, decide with Solon. Shared by the homepage and /hire/, so the
 * invitation reads the same wherever someone meets the closed door.
 */
function buildYourselfBand(all, hire, { heading = true } = {}) {
  const by = new Map(all.map((v) => [v.slug, v]));
  const paths = [
    ["loki", "Build it", "Describe what you want; a fleet of AI agents builds, tests and ships it, and you approve what goes live. The system the studio builds with."],
    ["orangecat", "Earn from it", "Sell it and get paid: pay links, services and backing, settled in Bitcoin straight to your wallet. Nobody holds your money but you."],
    ["solon", "Decide it together", "Run it with others: proposals and one-click votes for a team, a co-op or a community, with a record everyone can see."],
  ].filter(([slug]) => by.get(slug)?.url);
  const offers = hire?.offers ?? [];
  return `    <section class="section build-band" id="build-yourself">
      <div class="wrap">
        ${heading ? `<div class="section-head">
          <div class="stack-head"><span class="eyebrow">${esc(hire?.availability?.shortLine ?? "The studio")}</span><h2 class="display-2">Build it yourself — with the same system.</h2></div>
          <p class="lede">The studio is at capacity. You can build independently with free Loki. If you need payment or collective decisions, explore OrangeCat or Solon; you choose which tools fit your work.</p>
        </div>` : ""}
        <div class="build-paths">
${paths.map(([slug, verb, line]) => {
    const v = by.get(slug);
    return `          <a class="build-path" href="${esc(v.url)}">
            <span class="label">${esc(verb)}</span>
            <span class="build-path-name">${esc(v.name)}</span>
            <span class="build-path-line">${esc(line)}</span>
            <span class="build-path-go">Open ${esc(host(v.url))} ${ARROW}</span>
          </a>`;
  }).join("\n")}
        </div>
        <p class="build-wait">Rather have the studio build it? ${offers[0] ? `Engagements start from ${esc(offers[0].price)}${offers[0].unit ? ` ${esc(offers[0].unit)}` : ""}. ` : ""}<a class="textlink" href="${HIRE}">See the rates</a> and <a class="textlink" href="${HIRE}#waitlist">join the waitlist</a> to hear first when a slot opens.</p>
      </div>
    </section>`;
}

/** Where the chat mounts. Without JavaScript it says so and points onward. */
function chatMount({ title, starters }) {
  return `<div class="chat-mount" data-chat data-fc-avoid data-origin="${esc(LOKI_FEEDBACK.origin)}" data-token="${esc(LOKI_FEEDBACK.token)}" data-title="${esc(title)}" data-starters="${esc(JSON.stringify(starters))}">
          <p class="caption">The chat needs JavaScript. <a class="textlink" href="/work/">Browse every project</a> or <a class="textlink" href="${HIRE}#waitlist">join the waitlist</a>.</p>
        </div>`;
}

// ── pages ───────────────────────────────────────────────────────────────────
export function homePage(all, packages, cfg, origin, readings, hire) {
  const ventureBySlug = new Map(all.map((v) => [v.slug, v]));
  const alias = cfg.adopterAliases ?? {};
  const packageBySlug = new Map((packages.packages ?? []).map((p) => [p.slug, p]));
  const pkgCount = (packages.packages ?? []).length;
  const home = cfg.home ?? {};
  const flagshipSlugs = home.flagshipProjects ?? [];
  const packageSlugs = home.featuredPackages ?? [];
  const unique = (items) => items.length > 0 && new Set(items).size === items.length;
  if (!unique(flagshipSlugs) || flagshipSlugs.some((slug) => !ventureBySlug.has(slug))) {
    throw new Error("home.flagshipProjects must name distinct projects in the fleet map");
  }
  if (!unique(packageSlugs) || packageSlugs.some((slug) => !packageBySlug.has(slug))) {
    throw new Error("home.featuredPackages must name distinct packages in Fleet's package registry");
  }
  const flagships = flagshipSlugs.map((slug) => ventureBySlug.get(slug));
  const featuredPackages = packageSlugs.map((slug) => packageBySlug.get(slug));
  // The portfolio, shown rather than counted: running products and pilots
  // beyond the three flagships, each with its screenshot.
  const featuredWork = all
    .filter((v) => ["product", "pilot"].includes(v.stage) && !flagshipSlugs.includes(v.slug) && v.shot)
    .slice(0, 6);
  // Packages are for developers; on a portfolio they are one line, not a section.
  const pkgLine = featuredPackages
    .map((p) => `<a class="textlink" href="/packages/${esc(p.slug)}/" data-package="${esc(p.slug)}">${esc(p.slug)}</a>`)
    .join(", ").replace(/, (?=[^,]*$)/, " and ");
  // How the work gets done, with the numbers taken from Fleet's registry: how
  // many shared packages there are, and how many repositories use at least one.
  const adopterRepos = new Set((packages.packages ?? []).flatMap((p) => p.adopterNames ?? []));
  const methodSection = `    <section class="section method-section" id="how">
      <div class="wrap">
        <span class="kicker quiet">How the work gets done</span>
        <h2 class="headline-caps section-title">Execution, end to end.</h2>
        <ol class="steps">
          <li><span class="path-n">01</span><span class="step-title">From idea to a running service</span><p>Product, design, engineering and operations in one place: what to build, building it, and keeping it up, monitored and backed up afterwards. One studio owns the whole path, so nothing is lost between hand-offs.</p></li>
          <li><span class="path-n">02</span><span class="step-title">Built on shared parts</span><p>Sign-in, chat, search, mail and design are ${pkgCount} open packages, used across ${adopterRepos.size} repositories. Each is written once and fixed once, so a new product starts from parts that already work in production instead of from nothing. <a class="textlink" href="/packages/">The packages ${ARROW}</a></p></li>
          <li><span class="path-n">03</span><span class="step-title">Your hands on the same system</span><p>Loki is the system the studio builds with, open to anyone. Do the work yourself, bring in an approved builder, or hand it to the studio. Every way ends with something you own and can keep running.</p></li>
        </ol>
      </div>
    </section>`;
  // The front desk: the site's chat, where the Cat and Loki answer from the
  // public fleet map.
  const ask = home.ask;
  if (!ask?.headline || !ask.lede || !(ask.starters?.length >= 2)) {
    throw new Error("home.ask needs a headline, a lede and at least two starters");
  }
  const askSection = `    <section class="section ask-section" id="ask">
      <div class="wrap ask">
        <div class="ask-copy">
          <span class="kicker quiet">${esc(ask.eyebrow ?? "Ask")}</span>
          <h2 class="headline-caps section-title">${esc(ask.headline)}</h2>
          <p class="lede">${esc(ask.lede)}</p>
        </div>
        <div class="ask-sky">
          <div class="ask-chat">${chatMount({ title: "", starters: ask.starters })}</div>
        </div>
      </div>
    </section>`;
  const by = (slug) => ventureBySlug.get(slug);
  // The cheapest fixed price and the day rate, both published — "from X per
  // day" alone read as the entry price when the fixed Rescue is the smaller sum.
  const fixed = (hire?.offers ?? []).filter((o) => !o.unit).sort((a, b) => parseInt(a.price.replace(/\D/g, ""), 10) - parseInt(b.price.replace(/\D/g, ""), 10))[0];
  const daily = (hire?.offers ?? []).find((o) => o.unit);
  const studioFrom = fixed && daily ? `${esc(fixed.price)} fixed, or ${esc(daily.price)} ${esc(daily.unit)}` : fixed ? `From ${esc(fixed.price)}` : daily ? `From ${esc(daily.price)} ${esc(daily.unit)}` : "Published rates";
  const studioOpen = hire?.availability?.state !== "closed";
  // "How do you want it built?" — the one decision on the page, cheapest first.
  // The studio is not a separate world: it is the third answer, honestly
  // marked when it is full.
  const paths = [
    {
      n: "01", key: "self", title: "Build it yourself",
      price: "Free to start", when: "Start now", open: true,
      body: "Describe what you want in free Loki. A fleet of AI agents helps you build it, and you review what ships. OrangeCat and Solon are optional when you need them.",
      cta: "Start with Loki", href: LOKI_START,
    },
    {
      n: "02", key: "builder", title: "Hire a builder",
      // The card speaks to someone hiring. "Applications open" was a line for
      // builders, and "Meet the builders" led to an empty list.
      price: "Their own quote", when: "None listed yet", open: false,
      body: "Independent builders, approved by the studio on work they have shipped. You hire and pay them directly; the studio takes no cut. The first profiles appear once approved.",
      cta: "How builders are approved", href: "/builders/",
    },
    {
      n: "03", key: "studio", title: "The bitbaum studio",
      price: studioFrom, when: studioOpen ? "Taking projects" : "At capacity · waitlist open", open: studioOpen,
      body: "Bespoke, production-grade work: built, run and handed over so a normal team can keep it going.",
      cta: studioOpen ? "Talk to the studio" : "Join the waitlist", href: `${HIRE}#waitlist`,
    },
  ];
  const pathCards = paths.map((pth) => `          <a class="path" href="${esc(pth.href)}" data-path="${pth.key}">
            <span class="path-n">${pth.n}</span>
            <span class="path-title">${esc(pth.title)}</span>
            <span class="path-meta"><span class="path-price">${esc(pth.price)}</span><span class="path-when${pth.open ? " open" : ""}">${esc(pth.when)}</span></span>
            <span class="path-body">${esc(pth.body)}</span>
            <span class="path-cta">${esc(pth.cta)} ${ARROW}</span>
          </a>`).join("\n");
  const tools = flagships.map((v) => {
    if (!v.pillar || !v.homeLine) throw new Error(`home flagship ${v.slug} needs a pillar and concise homeLine`);
    return `          <a class="tool" href="/${esc(v.slug)}/" data-stack-project="${esc(v.slug)}">
            ${v.shot ? `<span class="tool-shot"><img src="/shots/${esc(v.slug)}.jpg" alt="" loading="lazy" width="1280" height="800"></span>` : ""}
            <span class="tool-copy"><span class="label">${esc(v.pillar)}</span>${pill(v)}</span>
            <span class="tool-name">${esc(v.name)}</span>
            <span class="tool-line">${esc(v.homeLine)}</span>
          </a>`;
  }).join("\n");
  const body = `  <main id="main" class="home-page">
${glassHero({
    // The rabbit only leads somewhere worth landing: the pages every visitor
    // should see, and the projects that are live and shown with a screenshot.
    burrowTo: ["/work/", "/studio/", "/builders/", ...all.filter((v) => ["product", "pilot"].includes(v.stage) && v.shot).map((v) => `/${v.slug}/`)],
    // Two readers, two doors, on the first screen: someone with a project,
    // and someone who builds. The work itself is one line down and in the nav.
    kicker: "Builders in the loop &middot; Zürich",
    lines: ["One trunk.", "Many products."],
    lede: "A studio, and a place for builders who work with agents. Build yours with the studio's own system, join as an independent builder, or put your project on the waitlist.",
    actions: `            <a class="btn-frame-accent" href="#start">Start a project ${ARROW}</a>
            <a class="btn-frame" href="/builders/">Become a builder</a>`,
  })}

    <section class="section paths-section" id="start">
      <div class="wrap">
        <span class="kicker quiet">Start a project</span>
        <h2 class="headline-caps section-title">How do you want it built?</h2>
        <div class="paths">
${pathCards}
        </div>
      </div>
    </section>

${methodSection}

    <section class="section" id="work-preview">
      <div class="wrap">
        <div class="home-section-head">
          <div><span class="kicker quiet">The work</span><h2 class="headline-caps section-title">Built here, running now</h2></div>
          <a class="textlink" href="/work/">All projects ${ARROW}</a>
        </div>
        <div class="grid home-work-grid">
${featuredWork.map((v) => card(v)).join("\n")}
        </div>
      </div>
    </section>


    <section class="section tools-section" id="tools">
      <div class="wrap">
        <span class="kicker quiet">The tools</span>
        <h2 class="headline-caps section-title">Earn. Build. Decide.</h2>
        <div class="tools">
${tools}
        </div>
      </div>
    </section>

    <section class="section join-section" id="join">
      <div class="wrap">
        <div class="home-section-head">
          <div><span class="kicker quiet">For builders</span><h2 class="headline-caps section-title">Build here, under your own name.</h2></div>
          <a class="textlink" href="/builders/">How it works ${ARROW}</a>
        </div>
        <ol class="steps">
          <li><span class="path-n">01</span><span class="step-title">Your customer, your price</span><p>An approved builder is hired and paid by the customer directly. You agree the scope and the price; the studio takes no cut.</p></li>
          <li><span class="path-n">02</span><span class="step-title">The studio's own parts</span><p>Loki directs the agents, and ${pkgCount} open packages cover what a product needs first: sign-in, chat, search, mail and design. A project starts from parts that already run.</p></li>
          <li><span class="path-n">03</span><span class="step-title">Approved on your work</span><p>Show something you built. A person at the studio reads it and answers in your private application. No exam; the course is optional.</p></li>
        </ol>
        <div class="bleed-actions quiet-actions"><a class="btn primary" href="/builders/#join">Become a builder ${ARROW}</a><a class="btn secondary" href="/packages/">Explore the packages</a></div>
        <p class="caption join-open"><span class="label">Open source</span> The MIT packages behind these products, like ${pkgLine}, are yours to use.</p>
      </div>
    </section>

${askSection}

  </main>`;
  return shell({
    title: "bitbaum — one trunk, many products",
    description: "A studio in Zürich, and a place for builders who work with agents. Agents do the typing and a person owns the judgement: build with Loki, join as an independent builder, or join the studio's waitlist.",
    path: "/", body, nav: "/", script: CHAT_SCRIPT,
  });
}

// ── builders ────────────────────────────────────────────────────────────────
export function buildersPage(packages = {}) {
  const pkgCount = (packages.packages ?? []).length;
  // What a builder gets, in the order they would ask. Every line is something
  // the portal and the directory already do; nothing here promises work.
  const gets = [
    ["Your own name", "You work under your own name, agree your own scope and price, and are paid by the customer directly. Applying costs nothing, and the studio takes no cut."],
    ["The studio's system", `Loki directs the agents, and ${pkgCount} open packages cover sign-in, chat, search, mail and design, so a project starts from parts that already run. <a href="/packages/">The packages</a>`],
    ["A profile people can check", "Once approved you propose a profile: your name, what you build, a link to your work, your rate, and whether you are available. The studio reviews it, and it is listed here only with your consent and while you are available."],
    ["Briefs with a scope", "A brief the studio assigns to you arrives in your private application with its scope. You deliver previews there, and the customer accepts an exact version."],
  ].map(([h, t]) => `          <div class="depth-block"><span class="label">${h}</span><p>${t}</p></div>`).join("\n");
  const body = `  <main id="main">
${fullBleed({ scene: "mycelium", cast: "partners", under: true, strong: true, body: `        <div class="bleed-copy rise">
          <span class="kicker">Builders</span><h1 class="headline-caps">Build here.</h1>
          <p class="bleed-lede">Builders in the loop: agents do the typing, and an independent builder the studio approved on their work owns the judgement. Work under your own name and agree your own scope and price.</p>
          <div class="bleed-actions"><a class="btn-frame-accent" href="#join">Become a builder ${ARROW}</a><a class="btn-frame" href="#builders">Find a builder</a></div>
          <p class="bleed-note">Already applied? <a href="/portal/">Open your application</a> &middot; <a href="${esc(BUILDER_SIGN_IN)}" rel="noopener">Builder sign-in</a></p>
        </div>` })}
    <section class="section" id="why"><div class="wrap">
      <span class="kicker quiet">What you get</span><h2 class="headline-caps section-title">Your name. The studio's parts.</h2>
      <div class="depth-blocks pairs">
${gets}
      </div>
      <p class="caption">No builder is listed yet and nobody is promised work: the first applications are being reviewed. Loki, OrangeCat and Solon are tools you may use, never a condition.</p>
    </div></section>
    <section class="section" id="how"><div class="wrap"><span class="kicker quiet">How approval works</span><h2 class="headline-caps section-title">Show your work. A person decides.</h2>
      <ol class="steps"><li><span class="path-n">01</span><span class="step-title">Show what you have built</span><p>Say who you are and link the work: a live product, a repository, a site you made for someone. For an experienced builder that is the whole application.</p></li><li><span class="path-n">02</span><span class="step-title">The studio decides</span><p>A person reads your work and answers in your private application, and by email if you give an address. No exam is required.</p></li><li><span class="path-n">03</span><span class="step-title">The course, if you want it</span><p>The <a href="/academy/">systems design course</a> ends in a capstone exam reviewed against a published rubric. Pass it and your profile shows the credential. Take it to learn, to prove it, or not at all.</p></li></ol>
    </div></section>
    <section class="section" id="join"><div class="wrap portal-layout"><div><span class="kicker quiet">Become a builder</span><h2 class="headline-caps section-title">Show what you build.</h2><p class="lede">Write it or say it: who you are, what you build, where the studio can see your work. No account and no course needed.</p>
      <ol class="next-steps" aria-label="What happens next">
        <li><strong>Now</strong> One message opens your private application. Its link appears here, and goes to your email if you give one.</li>
        <li><strong>Then</strong> A person at the studio reads your work and answers in the application.</li>
        <li><strong>Approved</strong> You propose your profile and set your availability; the studio reviews it before it is listed. You can connect an account so a lost link is never a lost profile.</li>
      </ol>
      <p><a class="textlink" href="/academy/">The optional course and its exam</a></p></div>${intakeMount({ purpose: "partner", prompt: "Hello. Who are you, what do you build, and where can the studio see your work? Write it or say it — one message opens your private application. Loki may ask a question or two; a person at the studio reads it and answers there." })}</div></section>
    <section class="section" id="builders"><div class="wrap">
      <span class="kicker quiet">Available builders</span><h2 class="headline-caps section-title">Hire a builder.</h2>
      <div class="portal-grid" data-partner-directory data-api-origin="${esc(LOKI_FEEDBACK.origin)}"><noscript><p>The directory needs JavaScript to check current availability. <a href="${HIRE}#waitlist">Send the studio a brief</a> or <a href="${LOKI_START}">use free Loki</a>.</p></noscript></div>
      <p class="caption">Builders are independent. Customers contract with and pay the builder directly. The studio takes no cut. Loki, OrangeCat and Solon are optional tools.</p>
    </div></section>
  </main>`;
  return shell({ title: "Builders — bitbaum", description: "Build here under your own name: how the studio approves independent builders, what an approved builder gets, and the directory of builders to hire.", path: "/builders/", body, nav: "/builders/", script: CHAT_SCRIPT + PORTAL_SCRIPT });
}

// A page that moved. The box serves files, not redirects, so the old address
// keeps a page that forwards there, fragment and all: /partners/#join was
// printed in places this build does not control.
export function movedPage(from, to) {
  const href = `${SITE}${to}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Moved — bitbaum</title>
<link rel="canonical" href="${esc(href)}">
<meta http-equiv="refresh" content="0; url=${esc(to)}">
<script>location.replace(${JSON.stringify(to)} + location.search + location.hash)</script>
</head>
<body>
<p>${esc(from)} is now <a href="${esc(to)}">${esc(to)}</a>.</p>
</body>
</html>
`;
}

export function portalPage() {
  return shell({ title: "Your project portal — bitbaum", description: "Follow your private Bitbaum brief, builder application and preview review.", path: "/portal/", body: `<main id="main"><section class="section"><div class="wrap portal-wrap"><span class="kicker quiet">Your private request</span><h1 class="headline-caps section-title">Project portal.</h1><div data-studio-portal data-api-origin="${esc(LOKI_FEEDBACK.origin)}" data-course="${esc(JSON.stringify(COURSE))}"><p>Opening your request…</p><noscript><p>The private portal needs JavaScript. Keep the complete link from your receipt and open it in a browser with JavaScript enabled.</p></noscript></div></div></section></main>`, script: PORTAL_SCRIPT });
}
export function privatePage() {
  return shell({ title: "Private projects — bitbaum", description: "Work that is not public yet, visible to the studio owner only.", path: "/private/", body: `<main id="main"><section class="section"><div class="wrap portal-wrap"><span class="kicker quiet">Not public yet</span><h1 class="headline-caps section-title">Private projects.</h1><p class="lede">Work built for people who have not agreed to be shown in public. Only the studio owner sees it here, signed in to Loki; each of them sees only their own preview, through its own link.</p><div data-private data-api-origin="${esc(LOKI_FEEDBACK.origin)}"><noscript><p>Private projects need JavaScript and a Loki sign-in.</p></noscript></div></div></section></main>`, script: PRIVATE_SCRIPT });
}

// What a wrong address shows. The box used to answer it with an empty page:
// no header, no way on. This file is that answer once Caddy is told to serve
// it for a missing path (site/DEPLOY.md, "Caddy on the box").
export function notFoundPage() {
  return shell({ title: "Nothing at this address — bitbaum", description: "This page moved or never existed.", path: "/404.html", body: `<main id="main"><section class="section"><div class="wrap portal-wrap"><span class="kicker quiet">Not found</span><h1 class="headline-caps section-title">Nothing at this address.</h1><p class="lede">The page moved or never existed. Everything the site has is one step from here.</p><div class="bleed-actions quiet-actions"><a class="btn primary" href="/work/">See the work ${ARROW}</a><a class="btn secondary" href="/builders/">Builders</a><a class="btn secondary" href="/packages/">Packages</a><a class="btn secondary" href="${HIRE}">Hire the studio</a></div><p class="caption">Looking for a private request? <a class="textlink" href="/portal/">Open your portal</a>.</p></div></section></main>` });
}

export function academyPage() {
  const lesson = renderRecord(readFileSync(join(here, "course", "first-lesson.md"), "utf8"));
  return shell({ title: "Systems design course — bitbaum", description: "Bitbaum's optional systems design course: the first lesson, the capstone exam and its rubric.", path: "/academy/", body: `<main id="main"><section class="section"><div class="wrap portal-wrap"><span class="kicker quiet">Systems design course · pilot</span><h1 class="headline-caps section-title">Design a system people can use.</h1><p class="lede">Agents do most of the building now; someone still has to judge what they built. This course teaches that judgement: one practical lesson so far, and a capstone exam reviewed by a person against the rubric below. It is optional for builders. Pass it and the credential shows on your profile; skip it and you are judged on your work, as everyone is.</p><div class="record">${lesson}<h2>Submit evidence for each dimension</h2>${COURSE.modules.map((m) => `<h3>${esc(m.title)}</h3><p>${esc(m.prompt)}</p>`).join("\n")}</div><div class="bleed-actions quiet-actions"><a class="btn primary" href="/builders/#join">Apply as a builder ${ARROW}</a><a class="btn secondary" href="/portal/">Already applied? Open your application</a></div><p class="caption">The capstone is submitted from your builder application, so the course starts with applying. <a class="textlink" href="/roadmap/">Follow course development</a></p></div></section></main>` });
}
export function recordPage(kind, all = [], cfg = {}) {
  // Drawn, not read: the roadmap as a board of horizons with progress, the
  // changelog as a timeline. The canonical text stays in the repository and
  // is linked; the page shows the state and opens the detail on request.
  const source = readFileSync(join(here, "..", `${kind.toUpperCase()}.md`), "utf8");
  const canonical = `https://github.com/bitbaum/bitbaum/blob/main/${kind.toUpperCase()}.md`;
  if (kind === "roadmap") {
    const r = renderRoadmap(source);
    // Across the studio first: what every project takes next, from its own
    // ROADMAP.md via the fleet map. Then the studio's own plan.
    const pf = renderPortfolio(all, cfg.stages ?? {});
    const body = `<main id="main"><section class="section record-page"><div class="wrap">
      <span class="kicker quiet">Building in public</span>
      <h1 class="headline-caps section-title">Roadmap.</h1>
      <p class="lede">Everything the studio is building, and the one step each project takes next. Each card is read from that project's own roadmap file, so it moves when the work does. Order carries priority; dates are not promised. Find a step worth taking.</p>
${pf.html}
      <nav class="record-doors" aria-label="Take a step"><a class="btn-frame-accent" href="/builders/#join">Take a step: apply as a builder ${ARROW}</a><a class="btn-frame" href="/packages/">Use the shared packages</a><a class="btn-frame" href="/#ask">Ask the Cat or Loki</a></nav>
      <h2 class="headline-caps section-title" id="studio">The studio itself.</h2>
      <p class="lede">This site, the builder directory and the studio's services, in the order it matters. ${r.done} of ${r.total} steps are done and verified in CI. <a class="textlink" href="${canonical}">The canonical record</a> has every word.</p>
${r.html}
      <nav class="record-doors" aria-label="Where next"><a class="btn-frame-accent" href="/work/">See what is built ${ARROW}</a><a class="btn-frame" href="/changelog/">What changed lately</a><a class="btn-frame" href="/#ask">Ask the Cat or Loki</a></nav>
    </div></section></main>`;
    return shell({ title: "Roadmap — bitbaum", description: "Every bitbaum project and the step it takes next, read from each project's own roadmap; then the studio's own plan.", path: "/roadmap/", body });
  }
  const c = renderChangelog(source);
  const body = `<main id="main"><section class="section record-page"><div class="wrap">
      <span class="kicker quiet">Building in public</span>
      <h1 class="headline-caps section-title">Changelog.</h1>
      <p class="lede">What shipped, newest first. One line each; open an entry for the rest. <a class="textlink" href="${canonical}">The canonical record</a> has every word.</p>
${c.html}
      <nav class="record-doors" aria-label="Where next"><a class="btn-frame-accent" href="/roadmap/">What comes next ${ARROW}</a><a class="btn-frame" href="/work/">See the work</a><a class="btn-frame" href="/#ask">Ask the Cat or Loki</a></nav>
    </div></section></main>`;
  return shell({ title: "Changelog — bitbaum", description: "Bitbaum's changelog: what shipped, newest first.", path: "/changelog/", body });
}


export function workPage(all, cfg) {
  const body = `  <main id="main">
    <section data-lodge class="stage stage-floored hero compact work-hero"><div class="wrap">
      <span class="eyebrow">The work</span>
      <h1 class="display-1">Everything built here, at its real stage.</h1>
      <p class="lede">Products and pilots in use, concepts built to show what is possible, and ideas named but not built — each labelled honestly.</p>
    </div></section>
${workSection(all, cfg)}
  </main>`;
  return shell({
    title: "The work — bitbaum",
    description: "Browse Bitbaum projects by readiness stage and field, from running beta products to concepts and projects not yet built.",
    path: "/work/", body, nav: "/work/", script: FILTER_SCRIPT,
  });
}

/**
 * The part of a product page that makes it more than a screenshot: the
 * problem it exists for, what it does about it, where it is heading, what is
 * being built now — and, for the three flagships, everything they do. All of
 * it from the product's Loki profile or its editorial stack block, never typed
 * into this page; an empty field renders nothing rather than a placeholder.
 */
/**
 * The share of a block's words already said above it at which printing the
 * block would say it twice. Measured on the catalogue: Diplodoctor's story
 * and solution share 97% of their words and Solon's 74% (the same sentence,
 * reworded); every distinct pair shares under half.
 */
const REPEATED_WORDS_SHARE = 0.6;
/** Most of `text`'s words already said in `said`. Words under four letters carry no meaning here. */
function repeats(text, said) {
  const words = (t) => new Set(String(t ?? "").toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const a = words(said), b = words(text);
  return b.size > 0 && [...b].filter((w) => a.has(w)).length / b.size >= REPEATED_WORDS_SHARE;
}

function ventureDepth(v) {
  const id = v.identity ?? {};
  const blocks = [
    ["The problem", id.problem],
    // Diplodoctor's story and its profile's solution are both its README:
    // the page printed the same paragraph twice, a screen apart.
    ["What it does", repeats(id.solution, v.story) ? null : id.solution],
    ["Where it is heading", id.vision],
  ].filter(([, t]) => t && String(t).trim());
  const does = v.stack?.does ?? [];
  const roadmap = (v.roadmap ?? []).slice(0, 5);
  if (!blocks.length && !does.length && !roadmap.length) return "";
  return `    <section class="section venture-depth">
      <div class="wrap">
${blocks.length ? `        <div class="depth-blocks">
${blocks.map(([h, t]) => `          <div class="depth-block"><span class="label">${esc(h)}</span><p>${esc(t)}</p></div>`).join("\n")}
        </div>` : ""}
${does.length ? `        <div class="depth-does">
          <h2 class="display-3">${esc(v.stack.headline ?? `What ${v.name} does`)}</h2>
          <ul>
${does.map((d) => `            <li>${esc(d)}</li>`).join("\n")}
          </ul>
          ${v.stack.connects ? `<p class="depth-connects"><span class="label">In the stack</span> ${esc(v.stack.connects)}</p>` : ""}
        </div>` : ""}
${roadmap.length ? `        <div class="depth-roadmap">
          <span class="label">${v.stage === "next" ? "The plan" : "Being built now"}</span>
          <ul>
${roadmap.map((r) => {
    const pct = Number(r.progress);
    return `            <li><span>${esc(r.title)}</span>${Number.isFinite(pct) && pct > 0 ? `<span class="depth-progress" role="img" aria-label="${Math.round(pct)}% done"><span style="width:${Math.min(100, Math.round(pct))}%"></span></span>` : ""}</li>`;
  }).join("\n")}
          </ul>
        </div>` : ""}
      </div>
    </section>`;
}

/**
 * A venture's profiles on the other two pillars, as anchors.
 *
 * Named rather than inlined because the flagship list counts them and the venture
 * page renders them, and those two must not disagree about what "has a
 * profile" means.
 */
export function profileLinks(v) {
  const p = v.profiles ?? {};
  return [
    p.orangecat ? `<a href="${esc(p.orangecat)}">OrangeCat</a>` : null,
    p.solon ? `<a href="${esc(p.solon)}">Solon</a>` : null,
  ].filter(Boolean);
}

/**
 * Where a project stands, in one line a visitor can read. The stage is the
 * site's own word; the address answering or not only qualifies it — a
 * product that answers is running whatever its register row still says
 * ("prospect" outlived Diplodoctor's first deploy by five weeks).
 */
function stageLine(v, stage) {
  if (v.stage === "next") return "Named, not built";
  const forWhom = v.for ? `, for ${esc(v.for)}` : "";
  if (v.stage === "product") return `Beta — ${v.running || v.status === "live" ? "running" : "not running right now"}, not released${forWhom}`;
  if (v.stage === "concept") return `Concept${v.status === "demo" ? " — a demo on mock data" : ""}${forWhom}`;
  return `${esc(stage?.title ?? v.stage)}${v.running ? " — running, not released" : ""}${forWhom}`;
}

export function venturePage(v, all, cfg, contact) {
  const i = all.indexOf(v);
  const prev = all[(i - 1 + all.length) % all.length];
  const next = all[(i + 1) % all.length];
  const stage = cfg.stages?.[v.stage];
  const facts = [
    // One row for where it stands. Stage and status used to be two rows that
    // said the same thing twice ("Product" over "Beta — running, not
    // released"); the stage leads and the running state qualifies it.
    ["Stage", stageLine(v, stage)],
    v.tags.length ? ["Field", v.tags.map((t) => `<a href="/work/#work?field=${esc(slugify(t))}">${esc(t)}</a>`).join(", ")] : null,
    v.since ? ["Since", monthYear(v.since)] : null,
    v.url ? ["Address", `<a href="${esc(v.url)}">${esc(host(v.url))}</a>`] : null,
    v.repo ? ["Source", `<a href="${esc(v.repo)}">${esc(v.repo.replace("https://github.com/", ""))}</a>`] : null,
    // Two of the three pillars, from the product's side: where it is funded and
    // found, and where its rules are decided. Absent ones are simply not listed
    // — a venture page is not the place to publish a gap; the register is
    // (fleet: scripts/ci/product-identity-audit.mjs).
    profileLinks(v).length ? ["Profiles", profileLinks(v).join(", ")] : null,
  ].filter(Boolean);
  // The other direction of "what uses these packages": from a product, to the
  // shared code it is made of.
  const built = v.uses.length
    ? `        <div class="uses"><span class="label">Built from</span><div class="chips">${v.uses.map((s) => `<a href="/packages/${esc(s)}/">${esc(s)}</a>`).join("")}</div></div>`
    : "";
  const body = `  <main id="main">
    <section data-lodge class="stage stage-floored venture-hero">
      <div class="wrap">
        <span class="eyebrow${v.status === "live" ? "" : " quiet"}">${esc(stage?.title ?? v.stage)}${v.pillar ? ` &middot; ${esc(v.pillar)}` : ""}${v.for ? ` &middot; for ${esc(v.for)}` : ""}</span>
        <h1 class="display-1">${esc(v.name)}</h1>
        <p class="lede">${esc(v.what)}</p>
        <div class="actions">
          ${v.url ? `<a class="btn primary" href="${esc(v.url)}">Open ${esc(host(v.url))} ${ARROW}</a>` : ""}
          ${v.repo ? `<a class="btn secondary" href="${esc(v.repo)}">Source</a>` : ""}
          ${contact ? `<a class="btn secondary" href="#ask">Ask about ${esc(v.name)}</a>` : ""}
        </div>
      </div>
    </section>
${v.shot ? `    <div class="wrap"><div class="venture-shot"><img src="/shots/${esc(v.slug)}.jpg" alt="${esc(v.name)} — screenshot of ${esc(host(v.url))}" width="1280" height="800"></div></div>` : ""}
    <section class="wrap venture-body">
      <div class="prose">
        ${v.story ? `<p>${esc(v.story)}</p>` : ""}
      </div>
      <div class="venture-facts">
${facts.map(([k, val]) => `        <div><span class="label">${esc(k)}</span><span>${val}</span></div>`).join("\n")}
${built}
      </div>
    </section>
${ventureDepth(v)}
${contact ? `    <section class="section" id="ask">
      <div class="wrap">
        <div class="section-head">
          <h2 class="display-2">Ask about ${esc(v.name)}</h2>
          <p class="lede">Ask anything about ${esc(v.name)} — the Cat and Loki answer right away from the project catalogue. Want a person instead? Send them the conversation.</p>
        </div>
        ${chatMount({
          title: "",
          starters: [`What is ${v.name}?`, `Is ${v.name} ready to use?`, `How could ${v.name} work for my organisation?`],
        })}
      </div>
    </section>` : ""}
    <div class="wrap"><div class="pager"><a href="/${esc(prev.slug)}/">&larr; ${esc(prev.name)}</a><a href="/work/#work?stage=${encodeURIComponent(v.stage)}">All ${esc((stage?.plural ?? "").toLowerCase())}</a><a href="/${esc(next.slug)}/">${esc(next.name)} &rarr;</a></div></div>
  </main>`;
  return shell({ title: `${v.name} — ${v.what}`, description: v.story || v.what, path: `/${v.slug}/`, body, image: v.shot ? `/shots/${v.slug}.jpg` : undefined, script: contact ? CHAT_SCRIPT : undefined });
}

export function studioPage(origin) {
  // The register lists public repositories only and carries the day it was
  // written; the page says both, so "every" is never wider than the list.
  const originDay = origin?.generatedAt ? new Date(origin.generatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
  const pillars = [
    ["/orangecat/", "Earn", "OrangeCat", "Payment links and Bitcoin settlement: turn who you are into income."],
    ["/loki/", "Build", "Loki", "Say what you want; a fleet of AI agents builds, tests and ships it, and you review what goes live."],
    ["/solon/", "Decide", "Solon", "Proposals, one-click votes under rules a group chose, and a public record."],
  ].map(([h, k, name, line]) => `          <a class="path" href="${h}"><span class="kicker quiet">${k}</span><span class="path-title">${name}</span><span class="path-body">${line}</span><span class="path-cta">Open ${name} ${ARROW}</span></a>`).join("\n");
  const facts = [
    ["Honest stages", `Every project is labelled by what can be verified — beta, pilot, in development, concept, not built — on the <a href="/work/">work catalogue</a>.`],
    ["People stay responsible", "Agents do implementation work in Loki; people set the goals, review the changes and answer for what ships."],
    ["Open by construction", `The packages are MIT-licensed and work built for someone else stays theirs. Contributor terms live in <a href="${CONTRIBUTING}">bitbaum/.github</a>.`],
    // In words, not figures: a count of repositories, downloads or stars
    // means nothing to a visitor without its context, and each one had to be
    // re-checked by the claims gate on every build. The registers keep the
    // numbers; the page says what they prove and where to read them.
    ["Proven origin", `Every public repository is stamped in the <a href="https://github.com/bitbaum/fleet/blob/main/registers/origin.json">origin register</a>${originDay ? ` (written ${originDay})` : ""}, its proof anchored in Bitcoin, and <a href="https://archive.softwareheritage.org/">Software Heritage</a> keeps archived copies.`],
    ["Readings, not forecasts", `Downloads, stars and income are recorded as dated readings in <a href="https://github.com/bitbaum/fleet/blob/main/registers/readings.json">Fleet's readings register</a>, our own CI installs included, and nothing here projects them forward.`],
    ["Zürich, hired by the day", `Fixed-price builds, and senior engineering by the day. Rates and the waitlist are on the <a href="${HIRE}">hire page</a>; the code is on <a href="${GITHUB}">GitHub</a>.`],
  ].map(([h, t]) => `          <div class="depth-block"><span class="label">${h}</span><p>${t}</p></div>`).join("\n");
  const body = `  <main id="main">
    <section data-lodge class="stage stage-floored hero compact">
      <div class="wrap">
        <span class="eyebrow">About bitbaum</span>
        <h1 class="display-1">Bit, and Baum.</h1>
        <p class="lede">Bit for software. Baum, German for tree, for the shape: many branches from one trunk, so a small group ships like a large one and the next person starts in the middle, not at the beginning.</p>
        <div class="actions">
          <a class="btn primary" href="/builders/">Build with us ${ARROW}</a>
          <a class="btn secondary" href="/work/">See the work</a>
        </div>
      </div>
    </section>
    <section class="section">
      <div class="wrap">
        <span class="kicker quiet">The trunk</span>
        <h2 class="headline-caps section-title">Earn. Build. Decide.</h2>
        <div class="paths">
${pillars}
        </div>
        <p class="caption">Three public beta products, one loop; the shared packages behind them are on the <a class="textlink" href="/packages/">packages page</a>.</p>
      </div>
    </section>
    <section class="section">
      <div class="wrap">
        <span class="kicker quiet">The rules</span>
        <h2 class="headline-caps section-title">What is true here.</h2>
        <div class="depth-blocks">
${facts}
        </div>
      </div>
    </section>
  </main>`;
  return shell({ title: "About bitbaum", description: "What Bitbaum builds, how its projects differ in readiness, and where the public numbers come from.", path: "/studio/", body, nav: "/studio/" });
}

// ── hire ────────────────────────────────────────────────────────────────────
//
// The page the primary button on every other page points at, so it is the one
// page that must not read as a different company. It lived on GitHub Pages in
// its own design, under a personal name and a superseded GitHub handle, with
// no way to make contact — a prospect's only link was a profile page.
//
// Rates, method and answers are editorial (site/hire.json). The evidence is
// NOT: the live-work list is derived from the same register as the rest of the
// site, which is why the old hand-typed one could quote a host that had been
// retired for two days.
// Requests go to Loki's feedback inbox — the one inbound surface in the fleet
// that is cross-origin safe, rate-limited, deduped, notified AND triaged in a
// real UI (/feedback). The token is public ON PURPOSE (widget_tokens schema).

/** The studio's one door, as a conversation (site/chat/chat.tsx, Intake):
 * one field, typed or spoken, nothing refused. A studio request or a partner
 * application becomes a private record on Loki with its own portal link.
 * Without JavaScript it says so. */
function intakeMount({ prompt, purpose = "studio", offerId = "" }) {
  return `        <div class="chat-mount intake-mount" data-intake data-fc-avoid data-purpose="${esc(purpose)}" data-origin="${esc(LOKI_FEEDBACK.origin)}" data-token="${esc(LOKI_FEEDBACK.token)}" data-offer-id="${esc(offerId)}" data-prompt="${esc(prompt)}">
          <p class="caption">${purpose === "partner" ? "Applications need" : "The waitlist needs"} JavaScript to reach the studio. <a class="textlink" href="/academy/">Read the pilot course</a> or <a class="textlink" href="/work/">browse every project</a> in the meantime.</p>
        </div>`;
}

const slug = (name) =>
  String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function hirePage(all, hire) {
  const body = `  <main id="main">
${fullBleed({ scene: "rings", under: true, body: `        <div class="bleed-copy rise">
          <span class="kicker">${esc(hire.eyebrow)}</span>
          <h1 class="headline-caps long">${esc(hire.title)}</h1>
          <p class="bleed-lede">${esc(hire.lede)}</p>
          <p class="bleed-notice">${esc(hire.availability.line)}</p>
          <div class="bleed-actions">
            <a class="btn-frame-accent" href="#waitlist">${esc(hire.availability.cta)} ${ARROW}</a>
            <a class="btn-frame" href="#build-yourself">Build it yourself now</a>
          </div>
        </div>` })}

    <section class="section" id="engagements">
      <div class="wrap">
        <div class="section-head">
          <h2 class="display-2">Engagements and rates</h2>
          <p class="lede">Published rather than quoted on request, so you can qualify yourself before writing a single email. Fixed-scope work is confirmed in writing before it starts.</p>
        </div>
        <div class="grid">
${hire.offers.map((o) => `          <a class="card text" href="#waitlist" data-engagement="${esc(o.name)}">
            <div class="card-body">
              <div class="card-top"><span class="card-name">${esc(o.name)}</span><span class="pill">${esc(o.shape)}</span></div>
              <span class="price">${esc(o.price)}${o.unit ? `<span class="price-unit">${esc(o.unit)}</span>` : ""}</span>
              <span class="card-what">${esc(o.what)}</span>
              <div class="pkg-links"><span>Request this &rarr;</span></div>
            </div>
          </a>`).join("\n")}
        </div>
      </div>
    </section>

    <section class="section" id="how">
      <div class="wrap">
        <div class="section-head">
          <h2 class="display-2">How we work</h2>
          <p class="lede">Four commitments that hold whether the engagement is two weeks or two years.</p>
        </div>
        <div class="grid two">
${hire.method.map((m) => `          <div class="method">
              <span class="card-name">${esc(m.title)}</span>
              <span class="card-what">${esc(m.what)}</span>
          </div>`).join("\n")}
        </div>
      </div>
    </section>

    <section class="section" id="questions">
      <div class="wrap">
        <div class="section-head">
          <h2 class="display-2">Questions people actually ask</h2>
        </div>
        <div class="qa">
${hire.faq.map((f) => `          <details>
            <summary>${esc(f.q)}</summary>
            <p>${esc(f.a)}</p>
          </details>`).join("\n")}
        </div>
      </div>
    </section>

    <section class="section" id="waitlist">
      <div class="wrap">
        <div class="section-head">
          <h2 class="display-2">${esc(hire.availability.cta)}</h2>
          <p class="lede">${esc(hire.waitlist.lede)}</p>
        </div>
        <div class="grid">
${hire.waitlist.promises.map((w) => `          <article class="card text">
            <div class="card-body">
              <span class="card-name">${esc(w.title)}</span>
              <span class="card-what">${esc(w.what)}</span>
            </div>
          </article>`).join("\n")}
        </div>
        <div class="portal-layout door-layout">
          <ol class="next-steps" aria-label="What happens when you send it">
            <li><strong>On send</strong> Your words are saved as a private request before anything answers. Sending books no work and agrees no price.</li>
            <li><strong>In seconds</strong> Loki, the studio's assistant, may ask what exists today, what must work and whether there is a deadline. Answer, or say "send it".</li>
            <li><strong>A person</strong> Someone at the studio reads all of it. What happens next shows on your private link: a portal with replies and previews once a website is named, a page that follows your note until then. Leave an email address and a link to follow it is sent there too.</li>
            <li><strong>A slot</strong> When one opens, the list is worked in the order it was joined.</li>
          </ol>
${intakeMount({ prompt: hire.waitlist.prompt, offerId: hire.commissioningOffer })}
        </div>
      </div>
    </section>

${buildYourselfBand(all, hire)}
  </main>`;
  return shell({
    title: "Hire the studio — bitbaum",
    description: `${hire.eyebrow}. ${hire.lede}`,
    path: "/hire/", body, nav: "/hire/", script: CHAT_SCRIPT + PORTAL_SCRIPT,
  });
}

// ── build ───────────────────────────────────────────────────────────────────
/** The installed chatkit release — what the bundle is built from. */
export function CHATKIT_VERSION() {
  return JSON.parse(readFileSync(join(here, "..", "node_modules", "@bitbaum", "chatkit", "package.json"), "utf8")).version;
}
/** The files built from installed packages rather than from this repo's own
 *  sources. A dependency bump changes them and nothing else, so the PR check
 *  compares the COMMITTED copies against a fresh build before rebuilding:
 *  a bump that does not carry its rebuilt bundle fails there, in review,
 *  instead of leaving site/dist naming one version while package.json names
 *  another (2026-10-27: dist on chatkit 0.12.0, package.json on ^0.17.1). */
export const PACKAGE_BUILT = (rel) => rel === "chat.js" || rel === "chatkit.css" || rel === "tokens.css" || rel.startsWith("vendor/");
export function render({ map, packages, origin, readings, cfg, hire, live = {}, packageRecords = { entries: {} } }) {
  const all = ventures(map, cfg, origin, packages, live);
  const files = new Map();
  files.set("index.html", homePage(all, packages, cfg, origin, readings, hire));
  files.set("work/index.html", workPage(all, cfg));
  files.set("map/index.html", loopsPage(all, cfg, packages));
  files.set("builders/index.html", buildersPage(packages));
  files.set("partners/index.html", movedPage("/partners/", "/builders/"));
  files.set("portal/index.html", portalPage());
  files.set("academy/index.html", academyPage());
  files.set("404.html", notFoundPage());
  files.set("roadmap/index.html", recordPage("roadmap", all, cfg));
  files.set("changelog/index.html", recordPage("changelog"));
  files.set("portal.js", readFileSync(join(here, "portal", "portal.js"), "utf8"));
  files.set("private/index.html", privatePage());
  files.set("private.js", readFileSync(join(here, "private", "private.js"), "utf8"));
  files.set("card.mjs", readFileSync(join(here, "card.mjs"), "utf8"));
  files.set("packages/index.html", packagesPage(packages, cfg, all));
  files.set("packages-filter.mjs", readFileSync(join(here, "packages-filter.mjs"), "utf8"));
  files.set("work-filter.mjs", readFileSync(join(here, "work-filter.mjs"), "utf8"));
  // The chat island: chatkit + React bundled once for every page that mounts it.
  // The chatkit release it was built from is in its first line and on every
  // mount (data-chatkit), so the served version is one curl away: on
  // 2026-10-27 the live chat still ran chatkit 0.12.0 — the Android mic that
  // repeated every partial ("build build me build me") — five releases after
  // the fix, and nothing on the page said so.
  const chatkitVersion = CHATKIT_VERSION();
  const bundle = buildSync({
    entryPoints: [join(here, "chat", "chat.tsx")],
    bundle: true,
    minify: true,
    format: "esm",
    jsx: "automatic",
    target: "es2020",
    define: { "process.env.NODE_ENV": '"production"', __CHATKIT_VERSION__: JSON.stringify(chatkitVersion) },
    banner: { js: `/* @bitbaum/chatkit ${chatkitVersion} — site/chat/chat.tsx, built by site/build.mjs */` },
    write: false,
    logLevel: "warning",
  });
  files.set("chat.js", bundle.outputFiles[0].text);
  files.set("chatkit.css", readFileSync(join(here, "..", "node_modules", "@bitbaum", "chatkit", "styles.css"), "utf8"));
  // Browser modules served as they are published: listkit owns the filters,
  // sort and URL state; searchkit owns what a typed word finds.
  for (const [name, pkg] of [["listkit", "listkit"], ["searchkit", "@bitbaum/searchkit"]]) {
    const root = join(here, "..", "node_modules", ...pkg.split("/"));
    const dist = join(root, "dist");
    if (!existsSync(join(dist, "index.js"))) throw new Error(`missing ${pkg} browser modules — run: pnpm install`);
    files.set(`vendor/${name}/LICENSE`, readFileSync(join(root, "LICENSE"), "utf8"));
    for (const file of readdirSync(dist).filter((file) => file.endsWith(".js"))) {
      files.set(`vendor/${name}/${file}`, readFileSync(join(dist, file), "utf8"));
    }
  }
  const shown = shownPackages(packages, cfg);
  for (const p of shown) files.set(`packages/${p.slug}/index.html`, packagePage(p, cfg, all, shown, packageRecords.entries?.[p.slug]));
  files.set("studio/index.html", studioPage(origin));
  files.set("hire/index.html", hirePage(all, hire));
  const commissioningOffer = hire.offers.find((o) => o.id === hire.commissioningOffer);
  if (!commissioningOffer) throw new Error("hire.commissioningOffer must name a published offer");
  // Public commissioning contract. Rates/capacity are authored only in hire.json;
  // Loki reads this view. The token is the same public write-only widget token.
  // `offers` (every published rate card) lets Loki's intake say which one a
  // request resembles without ever stating a price that is not here.
  files.set("commission.json", JSON.stringify({ version: 1, origin: SITE, availability: hire.availability, offer: commissioningOffer, offers: hire.offers, feedbackToken: LOKI_FEEDBACK.token, course: COURSE }, null, 2) + "\n");
  for (const v of all) files.set(`${v.slug}/index.html`, venturePage(v, all, cfg, hire?.contact?.email));
  files.set("map.json", JSON.stringify(publicMap(map, new Set(all.map((v) => v.slug)), cfg.overrides ?? {}), null, 2) + "\n");
  // Every public page the build writes is in the sitemap, because the sitemap
  // is derived from the same map of files — a page cannot exist and be
  // missing. The unlisted ones are left out on purpose.
  const pages = [...files.keys()].filter((f) => f.endsWith("index.html")).map((f) => `/${f.replace(/index\.html$/, "")}`).filter((p) => !UNLISTED.includes(p)).map((p) => `${SITE}${p}`).sort();
  files.set("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}\n</urlset>\n`);
  files.set("robots.txt", `User-agent: *\nAllow: /\nDisallow: /map.json\n\nSitemap: ${SITE}/sitemap.xml\n`);
  files.set("theme.mjs", readFileSync(join(here, "theme.mjs"), "utf8"));
  files.set("nav.mjs", readFileSync(join(here, "nav.mjs"), "utf8"));
  files.set("scenes.mjs", readFileSync(join(here, "scenes.mjs"), "utf8"));
  files.set("sky.mjs", readFileSync(join(here, "sky.mjs"), "utf8"));
  files.set("lodge.mjs", readFileSync(join(here, "lodge.mjs"), "utf8"));
  files.set("creatures.mjs", readFileSync(join(here, "creatures.mjs"), "utf8"));
  files.set("warp.mjs", readFileSync(join(here, "warp.mjs"), "utf8"));
  const register = castRegister(files);
  files.set("cast.json", JSON.stringify(register, null, 2) + "\n");
  return { all, files, castDoc: castDoc(register) };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  // --check-bundles: only the package-built files (see PACKAGE_BUILT), against
  // what is COMMITTED — run before any rebuild on a pull request.
  const bundlesOnly = args.has("--check-bundles");
  if (bundlesOnly) args.add("--check");
  if (args.has("--check")) args.add("--offline");
  const map = await fetchOrSnapshot(SOURCES.map, "map");
  const packages = await fetchOrSnapshot(SOURCES.packages, "packages");
  const origin = await fetchOrSnapshot(SOURCES.origin, "origin");
  const readings = await fetchOrSnapshot(SOURCES.readings, "readings");
  const cfg = JSON.parse(readFileSync(join(here, "overrides.json"), "utf8"));
  const hire = JSON.parse(readFileSync(join(here, "hire.json"), "utf8"));
  // Every shown venture's address, asked once (live.mjs). Offline and --check
  // read the answers the last online build kept, so both render alike.
  const liveSnapshot = join(here, "live.snapshot.json");
  let live = existsSync(liveSnapshot) ? JSON.parse(readFileSync(liveSnapshot, "utf8")) : {};
  if (!args.has("--offline")) {
    const urls = [
      ...(map.projects ?? []).map((p) => { const o = cfg.overrides?.[p.slug]; return o?.what && o.stage ? (o.url ?? p.urls?.live) : null; }),
      ...(cfg.extras ?? []).map((x) => (x.what && x.stage ? x.url : null)),
    ];
    live = await probeAll(urls);
    writeFileSync(liveSnapshot, JSON.stringify(live, null, 2) + "\n");
  }
  const packageRecords = await loadPackageRecords(packages, {
    snapshot: join(here, "package-records.snapshot.json"),
    offline: args.has("--offline"), requireFresh: args.has("--require-fresh"),
  });
  const { all, files, castDoc: castMd } = render({ map, packages, origin, readings, cfg, hire, live, packageRecords });
  files.set("sources.json", JSON.stringify({ fingerprint: fingerprint(sourceHashes) }) + "\n");
  for (const v of all) {
    if (v.stage !== v.stageTyped) console.warn(`${v.slug}: overrides.json says "${v.stageTyped}" but ${v.url} answers — shown as "${v.stage}". Correct its stage.`);
  }
  const pageCount = [...files.keys()].filter((file) => file.endsWith("index.html")).length;

  // A shot the page references must exist: a broken image on a product page
  // is worse than no product page.
  for (const v of all) {
    if (v.shot && !existsSync(join(DIST, "shots", `${v.slug}.jpg`))) {
      console.error(`missing shot for ${v.slug} — run: node site/shots.mjs ${v.slug}`);
      process.exit(1);
    }
  }
  // The share card every non-venture page points at must exist, for the same
  // reason a screenshot must: a broken image is worse than none.
  if (!existsSync(join(DIST, "og", "studio.png"))) {
    console.error("missing share card dist/og/studio.png — run: node site/og.mjs");
    process.exit(1);
  }
  // A tag no chip offers is a card nobody can filter to.
  const known = new Set(cfg.tagOrder ?? []);
  for (const v of all) {
    for (const t of v.tags) {
      if (!known.has(t)) { console.error(`${v.slug}: tag "${t}" is not in tagOrder`); process.exit(1); }
    }
  }

  const packageDir = join(DIST, "packages");
  const currentPackageSlugs = new Set(shownPackages(packages, cfg).map((entry) => entry.slug));
  const obsoletePackageDirs = existsSync(packageDir)
    ? readdirSync(packageDir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !currentPackageSlugs.has(entry.name))
    : [];
  if (args.has("--check")) {
    let stale = bundlesOnly ? 0 : obsoletePackageDirs.length;
    if (!bundlesOnly) for (const entry of obsoletePackageDirs) console.error(`stale: dist/packages/${entry.name} — package no longer appears in the catalogue`);
    for (const [rel, html] of files) {
      if (bundlesOnly && !PACKAGE_BUILT(rel)) continue;
      // What one build read, not output a second build can reproduce: two reads
      // of Loki's map a minute apart can differ in parts no page shows
      // (2026-12-15, it failed two publishes whose pages were identical).
      if (rel === "sources.json") continue;
      const p = join(DIST, rel);
      if (!existsSync(p) || readFileSync(p, "utf8") !== html) {
        const why = rel === "chat.js" ? ` — not built from the installed @bitbaum/chatkit ${CHATKIT_VERSION()} (committed: ${(existsSync(p) ? readFileSync(p, "utf8").match(/@bitbaum\/chatkit (\S+)/)?.[1] : null) ?? "unstamped"})` : "";
        console.error(`stale: dist/${rel}${why}`); stale++;
      }
    }
    if (!bundlesOnly && readFileSync(join(here, "styles.css"), "utf8") !== (existsSync(join(DIST, "styles.css")) ? readFileSync(join(DIST, "styles.css"), "utf8") : "")) { console.error("stale: dist/styles.css"); stale++; }
    {
      const src = join(here, "..", "node_modules", "@bitbaum", "design-tokens", "tokens.css");
      const want = existsSync(src) ? readFileSync(src, "utf8").replace(/url\(\.\/fonts\//g, "url(/fonts/") : "";
      const have = existsSync(join(DIST, "tokens.css")) ? readFileSync(join(DIST, "tokens.css"), "utf8") : "";
      if (want !== have) { console.error("stale: dist/tokens.css — the design tokens moved"); stale++; }
    }
    if (!bundlesOnly) {
      const doc = join(here, "..", "docs", "CAST.md");
      if ((existsSync(doc) ? readFileSync(doc, "utf8") : "") !== castMd) { console.error("stale: docs/CAST.md — the cast moved"); stale++; }
    }
    if (stale) { console.error(bundlesOnly ? "the committed bundles are not what the installed packages build — run: node site/build.mjs --offline, and commit site/dist" : `site/dist is behind the sources — run: node site/build.mjs`); process.exit(1); }
    console.log(bundlesOnly ? `site/dist bundles match the installed packages (chatkit ${CHATKIT_VERSION()})` : `site/dist is in sync (${pageCount} pages, ${files.size} generated files)`);
  } else {
    for (const [rel, html] of files) {
      mkdirSync(dirname(join(DIST, rel)), { recursive: true });
      writeFileSync(join(DIST, rel), html);
    }
    mkdirSync(join(here, "..", "docs"), { recursive: true });
    writeFileSync(join(here, "..", "docs", "CAST.md"), castMd);
    // Pages for ventures that no longer exist must not linger.
    for (const d of readdirSync(DIST, { withFileTypes: true })) {
      if (d.isDirectory() && !["shots", "fonts", "packages", "work", "map", "studio", "hire", "og", "vendor", "builders", "partners", "art", "portal", "private", "academy", "roadmap", "changelog"].includes(d.name) && !all.some((v) => v.slug === d.name)) rmSync(join(DIST, d.name), { recursive: true });
    }
    // Retired package pages must not survive a registry removal.
    for (const entry of obsoletePackageDirs) rmSync(join(packageDir, entry.name), { recursive: true });
    // Nor may a script nothing loads any more: the retired Starry Night layer
    // (starry.mjs) and the old ask.mjs were still served after the pages
    // stopped asking for them. A top-level file is either written by
    // this build or copied just below.
    const copied = new Set(["styles.css", "logo-mark.svg", "tokens.css"]);
    for (const d of readdirSync(DIST, { withFileTypes: true })) {
      if (d.isFile() && !files.has(d.name) && !copied.has(d.name)) rmSync(join(DIST, d.name));
    }
    cpSync(join(here, "styles.css"), join(DIST, "styles.css"));
    // Same rule, fewer generations — a favicon that cannot drift from the logo.
    writeFileSync(join(DIST, "logo-mark.svg"), MARK_FAVICON() + "\n");
    cpSync(join(here, "fonts"), join(DIST, "fonts"), { recursive: true });
    cpSync(join(here, "art"), join(DIST, "art"), { recursive: true, filter: (f) => !f.endsWith(".json") });
    // @bitbaum/design-tokens — the same SSOT OrangeCat, Loki and Solon consume.
    const tokensDir = join(here, "..", "node_modules", "@bitbaum", "design-tokens");
    if (!existsSync(join(tokensDir, "tokens.css"))) {
      console.error("missing @bitbaum/design-tokens — run: pnpm install");
      process.exit(1);
    }
    // The package's tokens.css asks for ./fonts/*; dist serves it from the root,
    // so the URLs are rewritten once here rather than duplicating the faces.
    const tokensCss = readFileSync(join(tokensDir, "tokens.css"), "utf8");
    writeFileSync(join(DIST, "tokens.css"), tokensCss.replace(/url\(\.\/fonts\//g, "url(/fonts/"));
    // Only the faces tokens.css asks for: the package ships every product's
    // faces, and a page should never carry fonts nothing loads.
    for (const [, file] of tokensCss.matchAll(/url\(\.\/fonts\/([^)"']+)\)/g)) {
      cpSync(join(tokensDir, "fonts", file), join(DIST, "fonts", file));
    }
    console.log(`wrote site/dist: ${pageCount} pages (${all.length} ventures, ${(packages.packages ?? []).length} packages), map ${map.generatedAt ?? "snapshot"}`);
    const orphans = all.filter((v) => v.uses.length === 0 && v.stage !== "next" && v.stage !== "concept").map((v) => v.slug);
    if (orphans.length) console.log(`  no shared packages recorded for: ${orphans.join(", ")}`);
  }
}
