# Handoff to PManager: Let Me Claude That (`letmeclaudethat`)

From the owner-started working session that built the app (CHARTER.md,
Boundaries, Working sessions outside the roles), 10 December 2026.

**In one line:** the app is built and tested, but not yet deployed, reviewed
or carded. This file gives PManager what it needs to:
- open `projects/letmeclaudethat/`;
- run the review;
- take the app through its first deploy, launch and maintenance.

## 1. The app

- **What it does.** In the spirit of Let Me Google That For You: someone types
  a question and gets a link. The link replays the question being typed into a
  mock chat, then Claude's real answer arriving, then offers "Continue in
  Claude" (`claude.ai/new?q=`).
- **Where answers come from.** The answer is made once, when the link is
  created, and stored. Opening a link never calls a model.
- **Who can make links.** Anyone, without signing in, behind a Turnstile check.
- **How a link gets its answer.** It comes from one of two places:
  - free answers, from the owner's key through the HintWise gateway. They use
    anonymous app-key mode, the pattern udebt set up (new-app guide,
    section 7, "Visitors who are not signed in");
  - the creator's own Anthropic key, used in their browser.
- **Model:** `claude-haiku-5-5`, with thinking off, effort low, and at most 800
  tokens. This names the model the app calls, which the no-model-names rule
  allows.
- **Option B.** The app lives in its own repository, `pisan-labs/let-me-claude-that-for-you`.
  It was to be renamed `pisan-labs/letmeclaudethat`; the rename is dropped
  (owner, 10 Dec: "no need to rename repository, proceed as is"). It runs as a Netlify site with
  one function (`netlify/functions/clips.mts`) and Netlify Blobs (store
  `clips`). There is no Supabase schema and no Render service.
- **Address:** `https://letmeclaudethat.hintwise.org`.

## 2. Where things are

- **Code:** the pull request from branch `build/letmeclaudethat` to `main`. It
  holds the whole app in three commits on top of the repository's "Initial
  commit". This file reaches PManager with that push.
- **Records in the repository, and where I suggest they go:**

| File | What it holds | Suggested home |
|---|---|---|
| `PLAN.md` | Research, product, spending controls, storage, how it fits HintWise, milestones (section 7), decisions D1 to D14 (section 11) | `projects/letmeclaudethat/spec/PLAN.md`. Section 11 becomes `build/DECISIONS.md` as D-1 to D-14 |
| `BRIEFING.md` | Scope, the owner's decisions of 10 December, non-goals | Its owner decisions go into the card's Directives, verbatim below |
| `HANDOFF.md` (this file) | Where the project stands | `projects/letmeclaudethat/HANDOFF.md`, adapted |
| `DEPLOY.md` | The first-deploy steps, environment, live check, rollback | Stays in the repository (deploy files) |
| `deploy/letmeclaudethat-llm-app.sql` | The gateway row with the proposed caps, and the kill switch | Copied to claude-built-apps `platform/supabase/ops/` when it is run |
| `CHANGES.md` | The session's journal | Stays (append-only) |

- **Removing the planning files from the app's repository.** Once copied, they
  can go in a later docs-only commit marked `[skip netlify]`. I suggest doing
  it at launch rather than now, so the reviewed head does not move.

## 3. The session, and whose word counts

- **The session.** It is a local Claude Code session in VS Code on the owner's
  Mac (MAC-30271119), session id `40cfa49a-9ef2-4878-ab62-820936b21655`. Its
  transcript exists only on that machine.
- **PManager cannot read that transcript.** So a yes the owner gives there
  counts only for that session's own actions, such as the push. Every T3 item
  below needs the owner's answer in PManager's own session.
- **Fixes after review.** The session may not stay open. I suggest that
  Reviewer's findings go to a Builder as directed work, so that the work stays
  inside the roles.

## 4. What was checked, and what was not

**Checked, on 10 December 2026:**
- **Unit tests:** 122 pass (Vitest), at 99.8% statement and 97.9% branch
  coverage. The minimum is 85%. They also pass on Node 22, the version Netlify
  and CI use.
- **Playwright, against the production build:** 10 tests pass. They cover:
  - the full flow;
  - own-key links through the real SDK, with `api.anthropic.com` faked;
  - the cap message and the "Use my own key instead" offer;
  - skip, reduced motion, and a missing link;
  - the footer under the CSP;
  - no sideways scroll at 375 px, and the theme switch;
  - an axe scan of both themes, with no serious or critical issue.

  Every test fails on a CSP violation.
- **Turnstile:** with Cloudflare's test keys, the real widget ran under the
  CSP, and the function's siteverify accepted the token (201).
- **Builds and audit:**
  - `netlify build --offline` bundles the function;
  - `npm audit --omit=dev` finds 0 vulnerabilities.
- **No secrets in the repository:** no Anthropic key and no service-role key.
  The constants in `gateway.ts` and `netlify.toml` are the platform's public
  anon key and Turnstile site key.

**Not checked:**
- **The real gateway.** No paid call has been made. The anonymous app-key path
  is tested only against a mocked gateway.
- **Production Netlify:**
  - Blobs in production;
  - the synchronous function time limit. The function gives the gateway 8.5 s,
    which I believe is inside 10 s, but I don't know the plan's limit;
  - whether production retries `.html` paths the way `netlify dev` does.
    `pathCode` in `handler.ts` copes either way.
- **Whether the platform Turnstile widget allows the subdomain** (DEPLOY.md
  step 7).
- **The `claude.ai/new?q=` prefill on the web today.** README states the
  limitation.
- **The CI workflow** (`.github/workflows/ci.yml`). It has never run, and its
  first run is the pull request's.
- **Not an accessibility-lens scan.** Milestone 5's acceptance named that
  scan; the axe scan stands in for it.
- **Anthropic's brand guidance.** The owner decided on 10 December that it is
  read before launch. Not done yet.

## 5. Proposed path through the pipeline

The app came in from outside the path. My suggestion is below; PManager
decides.

1. **Card and records.** Card at
   `code review (working session's pull request, build/letmeclaudethat)`.
   Records moved as in section 2.
2. **Code review.** A fresh Reviewer reviews the pull request, in
   `build/review-first-release-r<K>.md`. Fixes go to a Builder as directed
   work. Section 8 lists where to look hardest.
3. **Acceptance (release criterion 2).** A fresh Manager checks the acceptance
   criteria of PLAN.md section 7, milestones 1 to 5, on the mock:
   `cp .env.example .env && npm run dev:full`, which uses the fake provider
   and costs nothing. Manager also accepts the deviations in section 7 of this
   file, in `acceptance/first-release.md`.
4. **Platform setup.** DEPLOY.md steps 2 to 7 (step 1, the rename, is dropped), in parallel with 2 and 3:
   - the caps item (T3);
   - PManager runs the ops SQL, `anon-setup` and `analytics-register`, each at
     the owner-approval gate;
   - the owner makes the app key and checks Turnstile.
5. **Release.** PManager merges on the release criteria (step 8; nothing
   deploys yet). Then:
   - the owner imports the repository in Netlify with the three variables
     (step 9), which is the first deploy and the app's deploy of the day;
   - the owner turns previews off (step 10);
   - PManager runs "Attach custom domain" (step 11);
   - live check steps 1 to 4, free;
   - then step 5, one real link, under the caps item's yes;
   - all of it recorded in `releases/first-release.md`.
6. **After the release.**
   - Live acceptance: a fresh Manager checks the criteria live. These include
     "a link preview shows in Slack or iMessage", which only the live site can
     show.
   - Polish: Reviewer's security review of the whole app, and Manager's launch
     review, which reads Anthropic's brand guidance (section 10).
   - Then launch (PIPELINE.md, Launch), Marketer, and maintain.

**Lane.** I believe no standing authorization covers this release. It is a
working session's pull request, not an app under active build (authorization
2). It is an option B app, whose first-deploy steps are the owner's and run
behind the gate rather than through the Deploy workflow (authorization 3). So
the release item below is T3.

## 6. Paste-ready drafts

### The card, `projects/letmeclaudethat/README.md`

```markdown
# Let Me Claude That (`letmeclaudethat`)

- Stage: code review (working session's pull request, build/letmeclaudethat). Started 2026-12-10.
- What: a link that replays a question being asked of Claude and its real answer arriving; https://letmeclaudethat.hintwise.org, in its own repository pisan-labs/let-me-claude-that-for-you (option B; the rename to letmeclaudethat is dropped, owner 10 Dec: "no need to rename repository, proceed as is").
- Session: built by an owner-started working session outside the roles, a local Claude Code session in VS Code on the owner's Mac (MAC-30271119), id 40cfa49a-9ef2-4878-ab62-820936b21655; its transcript is not readable from the cloud.
- Links: spec/PLAN.md, build/DECISIONS.md, the pull request from build/letmeclaudethat, DEPLOY.md in the app's repository.

## Directives
- 2026-12-10, the owner, in the working session (verbatim): "I want the actual answers, possibly from a cheap Haiku model, to be part of the mock claude page to be part of the answer. I will provide a key, but would want strict controls on how much can be spent. The users should also have the option to input their own anthropic-key to create the video. The video will need to be stored somewhere, so not running the claude query multiple times, so supabase may be needed. 1. letmeclaudethat.hintwise.org 2. no 3. this repo for now 4. build in this environment first, move to hintwise workflow later 5. see above, full answer from actual claude call 6. do it from start 7. yes 8. yes"
  - Read with the session's questions: 1 the address; 2 letmeclaudethat.com is not the owner's; 3 the code stays in this repository; 4 built outside the workflow, moved in later; 5 the full answer from a real call; 6 real answers from the start; 7 the Snarky, Kind and Teach tones; 8 the name "Claude" with a disclaimer, and Anthropic's brand guidance read before launch.
- 2026-12-10, the owner, in the working session: "continue building the app. Resolve any decisions and let me know at the end what decisions were taken. polish it and get ready to deploy, but do not deploy it"

## Log
<UTC time> Card created by PManager from the working session's HANDOFF.md (pisan-labs/let-me-claude-that-for-you, build/letmeclaudethat).
```

### Inbox item: the caps and one test link (T3)

```markdown
---
id: 2026-12-10-letmeclaudethat-caps-and-test-call
from: pmanager (for the letmeclaudethat working session)
project: letmeclaudethat
tier: T3
raised: <when filed>
deadline:
---
Question: May Let Me Claude That spend on your Anthropic key through the gateway with these caps, and may PManager make one real link for the live check?
Options: 1. Yes: the app capped at $0.50 a day, $2 a week and $5 a month (UTC windows), Haiku only, max_tokens 1024, the shared visitors' daily cap equal to the app's ($0.50), and one test link after the first deploy (about $0.0003). 2. Other caps: name them. 3. The caps, but no test link until you say.
Recommendation: 1. One answer costs at most about $0.0006, so $5 a month is at least 8,000 answers; when a cap is reached, creators are offered their own key. The live check needs one real call to prove the gateway path.
If no answer: it waits; meanwhile the review, acceptance and the owner's other first-deploy steps continue.
Evidence: deploy/letmeclaudethat-llm-app.sql and PLAN.md section 3 in pisan-labs/let-me-claude-that-for-you; kill switch: update platform.llm_apps set enabled = false where slug = 'letmeclaudethat';
```

### Inbox item: the owner's first-deploy steps (T3, actions only the owner can take)

```markdown
---
id: 2026-12-10-letmeclaudethat-owner-steps
from: pmanager (for the letmeclaudethat working session)
project: letmeclaudethat
tier: T3
raised: <when filed>
deadline:
---
Question: Will you take the four owner steps for Let Me Claude That's first deploy? Step 2 can be done now; steps 3 to 5 after PManager has merged the pull request.
Options: 1. Yes, in this order:
  1. (Dropped: the repository keeps its name, owner 10 Dec: "no need to rename repository, proceed as is".)
  2. Run `KEY=$(openssl rand -base64 32); printf %s "$KEY" | shasum -a 256`. Send PManager only the hash; keep the key for step 4. Also in Cloudflare, Turnstile, check that the widget with site key 0x4AAAAAAF7YqIR2_9E_hu1x allows hintwise.org (or add letmeclaudethat.hintwise.org), and copy its secret.
  3. Netlify, Add new project, Import an existing project, pisan-labs/let-me-claude-that-for-you, site name letmeclaudethat. Before the first build, add the variables LLM_PROVIDER=gateway, HINTWISE_APP_KEY=<the key> and TURNSTILE_SECRET=<the secret>, the last two marked secret with Functions scope where the plan allows. Then deploy.
  4. Site configuration, Build and deploy, Branches and deploy contexts: turn off deploy previews and branch deploys.
  5. Tell PManager it is done, so it can attach the domain.
2. Not now.
Recommendation: 1. The Netlify import needs your login, and the key and the Turnstile secret must never pass through a session.
If no answer: it waits; meanwhile the review and acceptance continue.
Evidence: DEPLOY.md in pisan-labs/let-me-claude-that-for-you.
```

### The release item, once the review is done

```markdown
Pull request: <url>. Working session's pull request: the whole app (no milestone). Head <sha>.
Base: main.
Lane: needs the owner's yes (a working session's pull request, the first deploy of an option B app; no standing authorization names it).
Verdicts: Reviewer APPROVE (<link>); Manager ACCEPT (<link>).
Deploys: no at merge (no Netlify site yet); the owner's Netlify import is the first deploy.
First deploy: yes. No sign-in, so no app-hosts change and no sign-in-link redeploy. After the import: Attach custom domain (gate), then the live check in DEPLOY.md.
Migrations: none (Netlify Blobs; the gateway row is the ops SQL, under 2026-12-10-letmeclaudethat-caps-and-test-call).
Settles: none.
After a rollback: no.
Ruling: none.
```

### Keeper's row for `registry/apps.md` (apps in their own repositories)

```markdown
| letmeclaudethat | https://letmeclaudethat.hintwise.org | pisan-labs/let-me-claude-that-for-you (public) | Netlify with one function and Blobs; a merge to main deploys | none: anonymous creators behind Turnstile; free answers through the gateway's anonymous app-key mode (anon-setup), own-key answers in the browser | yes: GitHub Actions, lint, typecheck, unit tests with coverage, build, Playwright | Netlify Blobs store `clips`: per link the question, answer, tone, source, model, time and the delete token's sha256; no backup | <date> |
```

## 7. Deviations, for Manager to accept

From claude-built-apps `docs/new-app-guide.md`:
- **DEV-1. No sign-in and no accounts.** Creators are anonymous, and Turnstile
  guards link creation, so checklist items 2 and 3 do not apply.
  - Deletion is per link: the browser that made a link holds its delete token,
    and the server stores only the token's sha256.
  - Anyone can ask for a link's removal at builder@hintwise.org, through
    "Report this link".
  - The README says what is stored and how to delete it.
- **DEV-2. Storage is Netlify Blobs, not the shared Supabase project.** So
  there is no migration, no `app_letmeclaudethat` schema and no
  `check-schema`.
  - paste-md is the precedent.
  - There is no backup.
  - Why: one write and many anonymous reads by code is key-value work (D2 in
    PLAN.md). `BlobsStore` sits behind a `ClipStore` interface, so moving
    storage is one file.

From PLAN.md, changed during the build:
- **DEV-3. One static Open Graph card for every link.** It replaces previews
  that show the question (milestone 3). That needs no edge function on every
  view, and keeps the question away from unfurl bots (D12).
- **DEV-4. The planned redirect to Claude at the end of the replay was
  dropped.** "Continue in Claude" is a button instead, because the answer is
  already on the page (D10).

## 8. Where Reviewer should look hardest

1. **Own-key answers are stored as the browser sends them** (D7).
   - The risk: the server cannot verify them, so anyone can store an arbitrary
     "answer" under `source: byok`. That makes a fake "Claude said this" link
     possible.
   - Mitigations:
     - Turnstile is required here too;
     - the replay labels such answers, above the chat from the start of the
       replay (RLM.1): "Answered with the sender's own Anthropic key.
       HintWise did not make or check this answer.";
     - length caps;
     - Markdown rendered through DOMPurify under the CSP;
     - "Report this link".
   - Manager may want to judge this as a product risk, not only a code one.
2. **Rendering:** `src/lib/markdown.ts` (marked plus DOMPurify, with images,
   styles and forms forbidden; since review round 1, RLM.1, links are shown as
   plain text with their full address, never as anchors).
   Also the CSP in `csp.ts`, a build-time meta tag with
   `frame-ancestors 'none'` as a header in `netlify.toml`.
3. **Input cleaning:** `src/shared/text.ts` strips invisible characters (Unicode
   tags, bidi controls, zero-width characters, control characters) from
   questions and answers.
4. **The API:** `netlify/functions/lib/handler.ts`. It covers:
   - the order of checks: body size, question, bot check, then provider;
   - the delete token compared by hash;
   - the `pathCode` regex.
5. **The gateway call:** `netlify/functions/lib/gateway.ts`, with its timeout,
   cap mapping, and logging that never includes the question.
6. **Own keys in the browser:** `src/lib/byok.ts`.
   - The key is kept only if "Remember my key" is ticked, under
     `hintwise.anthropicKey`.
   - It is sent only to `api.anthropic.com`.

## 9. The new-app guide's checklist (section 10)

| # | Item | State |
|---|---|---|
| 1 | Slug, repository name and host match | Slug and host match; the repository name does not, by the owner's choice (10 Dec: "no need to rename repository, proceed as is"; DEPLOY.md step 1 dropped) |
| 2 | Sign-in from the template | Does not apply (DEV-1) |
| 3 | Label on the sign-in allow-list | Does not apply (DEV-1) |
| 4 | Migration, `llm_apps` row, caps, 429 in plain words | No migration; the row and caps are the ops SQL, pending the owner. Each 429 scope is shown in plain words, with the reset time in local time and the own-key offer |
| 5 | No Anthropic or service-role key | Holds (grep, and DEPLOY.md's environment table) |
| 6 | Footer once, favicon, 375 px, theme switch, both themes scanned | Holds (Playwright). The footer, `hw-events.js` and `hw-theme.js` are byte-for-byte copies pinned by sha256 tests |
| 7 | Netlify import with previews off, domain attached | Pending (DEPLOY.md steps 9 to 11) |
| 8 | Links only the hintwise.org address | Holds. The only other hosts are claude.ai (Continue in Claude), Cloudflare's Turnstile, the gateway, and the footer's own links |

## 10. Open items, and things I am unsure of

- **Anthropic's brand guidance before launch.** The owner decided it is read
  before launch. I suggest Manager's launch review includes it.
  - What it should look at: the name "Let Me Claude That", "Claude" in the
    page title, and the disclaimer ("Not affiliated with or endorsed by
    Anthropic. Claude is a trademark of Anthropic, PBC.").
  - If the guidance rules the name out, the slug, repository and address
    change. That is cheaper before launch than after.
- **The function time limit.** Time the first real call (DEPLOY.md, live check
  step 6).
- **Turnstile hostnames.** DEPLOY.md step 7.
- **The `?q=` prefill on claude.ai.** If claude.ai stops accepting it,
  "Continue in Claude" opens an empty chat. README says so.
- **Commit messages.** The session's commits end with
  `Co-Authored-By: Claude <noreply@anthropic.com>`, without a model name, as
  the guide asks.
- **Launch facts:**
  - One-line description: "Make a link that replays a question being asked of
    Claude and its real answer arriving."
  - The Open Graph card, `public/og.png` (1200×630, from
    `scripts/og-card.html`), could seed the Studio image.
  - There are no mirror files: the repository is public itself.
