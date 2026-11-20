# What bitbaum.orangecat.ch is for

**One sentence.** It is the proof and the door: it shows, with evidence anyone
can check, what the studio has built and why, so that the few people who
matter — someone who might commission work, adopt a package, receive an
application, or join — can decide in two minutes and take the next step.

Read this before adding a section. A new thing being true is not a reason to
put it on the site; serving one of the readers below is.

## Historical arrival audit — 2026-09-15

This is a dated baseline, not a current audience report. Re-run `site/visits.sh`
before using it to make present-day decisions.

Almost nobody, and the reason is structural, not visual.

- **Traffic.** In the retained access log (Caddy keeps three 50 MB rolls,
  which the Loki API fills within a day), this host received **33 of 112,533
  requests** on the box. The requests with a browser user agent came from four
  addresses — the server's own publish checks and three hosting-provider
  addresses — and hit `/robots.txt`, `/hire/` and `/`. **No request carried an
  external referrer.**
- **Nothing linked here.** No repository outside `bitbaum/bitbaum`, not the
  organisation's GitHub page (website field empty, no profile README), not the
  personal profile README, and the personal website field pointed at the old
  hire address.
- **Shares rendered as bare text.** `robots.txt` and `sitemap.xml` returned 404
  and no page carried a share image.
- **The one audience that measurably exists** is developers using the shared
  packages: 6,812 npm downloads in 30 days (CI installs included). They arrive
  on npm and GitHub, never here. Everything else in the readings register is
  near zero: 2 stars, 1 fork, 0 paying clients, CHF 0 revenue.

So the first job is **arrival**, and layout is second. See "How people arrive".

## Who it must serve — in order

| # | Reader | What they need to decide | Where they land | Their door |
|---|---|---|---|---|
| 1 | **Someone who might commission work** — a founder, a team without a senior engineer, an organisation with a rescue | Is this supplier real and senior, what does it cost, and is it worth waiting for? | `/hire/`, with venture pages as evidence | the waitlist conversation |
| 2 | **A developer who already uses a package** | Is this maintained, and what else is here? | `/packages/`, reached from a package README | install, source |
| 3 | **An organisation receiving an application** — a public service, a non-profit, AOZ, SBB, Stadt Zürich | What exists, how real is it, can I reply? | one venture page, sent as a direct link | "Ask about …" on that page |
| 4 | **A builder who might join** — an independent person who would work here under their own name, or contribute to a package | What do I get, what is the bar, how does work reach me, and how do I get back in? | `/builders/`, reached from the first screen of the home page and from `/#join` | the application conversation; contributor terms and a pull request for a package |
| 5 | **An agent** | What exists, where, in what state? | `/map.json` (redacted catalogue — no ops changelog) | — |

Reader 1 is first because it is the only near-term path to revenue. Reader 4 is
the long-term ambition — more than one person building here, on OrangeCat,
Loki and Solon — and is fourth only because what the site can honestly promise
a contributor today is small (see below).

**Not a reader:** a user of one product (each has its own site — route, do not
duplicate), a backer in the funding sense (OrangeCat is where a project is
backed; a venture page links its profile when one exists), and anyone looking
for a list of gaps (the fleet registers publish those, not this page).

## What each page is for

- **`/`** — two doors on the first screen (start a project, become a
  builder), the three ways to get something built with the current waitlist
  route, running work with screenshots, the flagship products (OrangeCat, Loki
  and Solon), a section for builders (`#join`) that also names three selected
  packages, and the front-desk chat. The complete work catalogue and package
  list have their own pages.
- **`/work/`** — all projects that have an editorial profile, filtered by
  readiness stage and field. “Not built” is a real stage, not a roadmap promise.
- **Venture pages** — must stand alone, because reader 3 arrives on one with no
  other context: the problem, what exists, the honest stage, a screenshot a
  machine took, and a way to reply.
- **`/packages/`** — every package with its adopters and a direct profile, so a
  developer can search by capability, filter by category or adoption, compare
  usage, follow the package's canonical README and release history, and judge
  what it has survived. The package/adopter facts stay derived from Fleet's
  manifests; the shared listkit package owns the filter, sort and URL-state
  rules, and searchkit owns what a typed word finds (typos, prefixes, umlauts).
- **`/hire/`** — published rates, the method, the answers, and one door: a
  waitlist. **Rates are public and capacity is stated** (2026-09-17): the real
  number lets a reader qualify themselves before writing, and the notice under
  the headline says no engagement is starting right now, so the page sells a
  place in the queue rather than a start date. That also makes the list a
  demand signal — who wants what, at these prices, is worth knowing before
  capacity opens. Written in the company's voice, never one person's. The door
  is one field, typed or spoken, that posts to Loki: a message that names a
  website, or a builder's application, goes to the studio intake
  (`POST /api/studio-intake`) and hands back a private portal at `/portal/`;
  a message with no website is filed as a note (`POST /api/feedback`) and
  hands back Loki's page for that note. It refuses nothing for its shape. No mailbox and no `mailto` are rendered. On failure the visitor's
  words stay on the page and "Try again" resends them under the same receipt. **`node site/check-hire.mjs
  <base-url>` pins this in a real browser** — rates present, no first-person
  voice, one field with a microphone, engagement carried into the request, and a
  recoverable failure path; `node site/check-studio-api.mjs` checks the
  deployed intake API without creating a request.
  Run both against the live URL after publishing.
- **`/studio/`** — the thesis and the rules, for the reader who wants the why.
- **`/builders/`** — the builder's landing page, in the order a builder asks:
  what an approved builder gets, how approval works, the application (one
  message, with what happens next beside it), then the directory of builders to
  hire. Every line under "what you get" is something the portal or the
  directory already does; the page says in words that no builder is listed yet
  and that nobody is promised work. `/partners/` is a forwarding page to it
  (kept because the old address was printed elsewhere) and is left out of the
  sitemap.

## One word per destination (2026-11-12)

The header, the phone menu and the footer use the same word for the same
place: **Work** (`/work/`), **Builders** (`/builders/`), **Packages**
(`/packages/`), **Studio** / "Hire the studio" (`/hire/`), **About bitbaum**
(`/studio/`). "Studio" used to mean `/hire/` in the header while the menu said
"About bitbaum" for `/studio/`.

Sign-in has one honest name per state. Today the site holds no accounts and
the only sign-in is Loki's page for an approved builder who connected an
account, so the link says **Builder sign-in**. It becomes **Sign in**, in the
header, when the header can show who is signed in (ROADMAP, "Sign in from the
studio site").

## Builders in the loop — the word and the line (decided 2026-10-30)

- **"Builder"** is the public word for the independent person the studio approves
  on their shipped work and a customer hires directly. Not "partner": a partner
  reads as co-ownership or a revenue share, which the site must never promise,
  and it collides with how other companies use the word (technology vendors).
- **"Builders in the loop"** is the positioning: agents do the typing, and a
  builder owns the judgement. It covers all three ways to start a project —
  in Loki *you* are the builder in the loop; a hired builder is one the studio
  approved; the studio uses its own. Where both senses could meet ("Build it
  yourself" next to "Hire a builder"), say **approved builder** for the person
  you hire.
- `/hire/` keeps "senior" and "engineering" where they describe the studio's
  paid service: that reader is asking whether a supplier is real and senior.
- Internal identifiers that other systems read — the intake `purpose:
  "partner"`, `/api/studio-partners`, the `#partner=` hand-off and Loki's
  `/studio/partner` — keep their names; only words a person reads changed.

## How people arrive — the part that actually matters

A page nobody reaches helps nobody. In leverage order:

1. **Shared links render properly** — share image and title on every page. *Done.*
2. **The GitHub organisation page** — website field and a profile README
  pointing at the studio, work catalogue and packages.
3. **The personal GitHub profile** — README and website field land on the site.
4. **Every package README** links back ("part of bitbaum"), routing package
  developers to the studio and the corresponding `/packages/#<slug>` profile.
5. **Applications link a venture page**, not the home page.
6. **OrangeCat articles** link the venture or package they are about.

## What this site must never say

- **"Client."** There are none. `client-app` in the hosting register is a
  provisioning fact; publicly those are *pilots* and *concepts*.
- **"Live" or "released" as a maturity claim.** Public services are labelled
  beta; pilots, development, concepts, and not-built work keep their own stage.
- **"Not built" for anything whose address answers.** Stages in
  `overrides.json` are editorial, and a word typed once goes stale: Diplodoctor
  and Causius ran for five weeks as "Named, not built" (found 2026-10-18). Every
  online build now asks each shown address (`site/live.mjs`, answers kept in
  `live.snapshot.json`), shows a running "not built" as in development at the
  least and prints the stale line; `check-claims.mjs` asks the addresses again
  and fails if any running one is labelled not built.
- **A start date, or any implication of capacity there isn't.** Rates ARE
  published — that is what lets a reader qualify themselves — but while
  `availability.state` is `closed`, every door leads to the waitlist and the
  page says so before the numbers. Publishing a rate is honest; implying
  someone can start next week is not.
- **"I", "my", or anything that frames this as one person's desk** on `/hire/`.
  A reader deciding whether to trust a supplier with a production system is
  reading a company, and the register-derived evidence on that page is the
  company's. (The visitor's own draft email is the one place "I" is right.)
- **"One-person studio"**, or any solo framing. The point of the stack is that
  more than one person can build here.
- **"Partner" for an approved builder.** See "Builders in the loop" above.
- **A payment or revenue-share promise.** No active originator-payment scheme
  is being offered. Do not imply that contributors are owed a percentage or
  that a policy vote already exists.
- **Anything hand-typed that a register already knows.** Counts, names and
  hosts are derived; a static image carries no numbers.

## How we will know it works

Read weekly, once they can be read:

- visits with an external referrer, and from where: `bash site/visits.sh [days]`
  reads this host's own log (90 days retained) and prints referrers, paths and
  agents. A referrer is the only evidence a link sent someone here;
- **waitlist signups, and which engagement they name** — the point of showing
  rates beside a closed door is that joining is a costly-enough signal to be
  worth counting: triage in Loki's studio requests (status `waitlisted`), which
  carry the engagement the reader clicked;
- package-README referrals (referrer `npmjs.com` or `github.com`);
- stars and downloads in `fleet/registers/readings.json`.

## Open decisions — Cato's, not the site's

0. **How far up the builder moves.** The owner's direction on 2026-11-12 is
   that Bitbaum becomes a platform for builders, not only a studio. The site
   now gives the builder a door on the first screen and a landing page of
   their own, but the reader order above is unchanged and the headline is
   still "One trunk. Many products." Whether the builder becomes reader 1,
   and whether the headline changes, are not decided here.

1. **The credibility spine on `/hire/`** — the finance-to-engineering path is
   the strongest differentiator on record and appears nowhere on the site.
   Publish only in wording Cato has confirmed.
2. **The named legal party** in Loki's licence, terms and privacy policy.

Measurement is no longer one of these: this host writes its own access log
(`/etc/caddy/apps.d/bitbaum.caddy`, 5mb rolls, 20 kept, 90 days) and
`site/visits.sh` reads it.

---

created_date: 2026-09-15
last_modified_date: 2026-11-12
last_modified_summary: The builder has a door on the first screen and a landing page; one word per destination across header, menu and footer; sign-in named for what it is.
