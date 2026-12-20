# Let Me Claude That: plan

Version 2, 10 December 2026. It replaces the first draft of the same day,
after the owner's answers:
- the address is `letmeclaudethat.hintwise.org`;
- the code lives in this repository for now;
- the app is built in this environment first and moves into the HintWise
  workflow later;
- the page shows Claude's real answer from the start;
- it offers tones;
- the name "Claude" is used with a disclaimer.

Items marked **open** wait for the owner (section 11). Where a recommendation
exists, the plan assumes it.

## 1. How letmegooglethat.com works (research)

**The joke.** Someone asks you a question they could have searched. You type
it into the site, get a link and send it. The link plays a short animation of
the question being typed into a search box, then lands on the real results.

**Creator flow.** Type the question and get
`https://letmegooglethat.com/?q=<question>`, with Copy, Preview and Shorten
buttons.

**Recipient flow.** AP described this for the original in 2009, and the
open-source clone JaKu01/lmgtfy follows the same steps:
1. A mock search page appears.
2. A cursor glides to the box and the question is typed letter by letter
   (150 ms a character in the clone).
3. The cursor clicks Search and "Was that so hard?" appears.
4. The browser goes to the real results.

**Under the hood.** Everything runs in the browser, and the question is the
URL. There are no accounts and no storage, and the clone is 61 lines of
JavaScript. letmegooglethat.com earns money from merch and donations.

**History.**
- 2008: Jim Garvin and Ryan McGeary launch lmgtfy.com.
- 2009: an AP story.
- 2010: a TechCrunch critique, and letmegooglethat.com appears.
- 2011: the phrase peaks on Google Trends.

**Reception.** Everyone agrees it is a jab. Dictionary.com: "always intended
to be sarcastic and even condescending". lmgtfy.com itself: "a tease, not
tech support".

**Claude versions already out there** (checked 10 December 2026):

| Site | State | What it does |
|---|---|---|
| letmeclaudeit.com | live | Animation, then `claude.ai/new?q=`. No answer on the page |
| letmeclaudethatforyou.com (persuc/lmctfy, 2024) | dead | The same |
| letmegpt.com | live | The GPT version, linked from letmegooglethat.com |
| letmeclaudethat.com | parked since 19 February 2026, not the owner's | — |

None of them shows a real answer. Ours does. That, the tones and the HintWise
brand are what set it apart.

## 2. The product

**Goal.** Turn "you could have asked Claude" into a link that replays the
question being asked and Claude's real answer arriving, in a few seconds.
- **Customer:** anyone who answers the same questions over and over.
- **Kind:** a fun app.

**Creator page** (`/`):
1. "What did they ask you?": at most 500 characters, with a counter.
2. Tone: Snarky (the default), Kind or Teach.
3. "Answer with": **HintWise's free allowance** (the default) or **my own
   Anthropic key**.
   - The key field appears only for the second choice.
   - The key is kept in this browser only when "Remember my key" is ticked.
4. A bot check (Cloudflare Turnstile), then **Create link**. "Asking Claude…"
   shows while the answer is made, once.
5. The result: `https://letmeclaudethat.hintwise.org/c/<code>`, with these
   buttons:
   - Copy, Share (the Web Share API on phones) and Preview;
   - Delete this link, whose delete token is kept in this browser.
6. When the free allowance is used up, the page says so in plain words, with
   the time it comes back, and offers "use your own key".

**Recipient page** (`/c/<code>`): a mock chat page.

| Step | Caption (Snarky) | What moves |
|---|---|---|
| 1 | "Step 1: open Claude." | `claude.ai` typed into a mock address bar |
| 2 | "Step 2: type the question." | The cursor glides to the box and the question is typed |
| 3 | "Step 3: press Enter." | The cursor clicks send, and the question becomes the user's message |
| 4 | "Step 4: read the answer." | The stored answer streams in, word by word, rendered as Markdown |
| 5 | "That took 11 seconds." (the real time) | The punchline, then four buttons: **Continue in Claude** (`claude.ai/new?q=`, the question filled in), **Open in the desktop app** (`claude://claude.ai/new?q=`), **Replay** and **Make your own** |

- The answer is on the page, so there is no automatic redirect.
- Typing and streaming speeds adapt to the length: the whole replay takes 8
  to 15 s, and Skip shows the end at once.
- A label under the answer says where it came from:
  - "Answered by Claude Haiku through HintWise when this link was made, on
    <date>"; or
  - "Answered with the sender's own Anthropic key. HintWise did not make or
    check this answer."

**The "video" is replayed, not recorded** (**open**, Q5). What is stored is
the question, the answer and the tone. The page replays the animation from
them every time. It looks like a video, costs almost nothing to store, stays
sharp on every screen, and never calls Claude again. A downloadable video
file (to post on social media) could come later, recorded in the browser.

**Tones** change only the captions and the punchline, never the answer:
- **Snarky:** as above.
- **Kind:** "Here's a shortcut for next time" … "Claude answered this one in
  seconds."
- **Teach:** after the answer, two or three tips on asking better, picked by
  simple rules (for example, "say what you've tried", "say what you want
  back"). No extra model call.

All the captions are our own wording, not LMGTFY's.

**Access.**
- With `prefers-reduced-motion`, the page shows the final state at once, with
  the steps as a list.
- Captions are in an `aria-live="polite"` region, and Skip and Replay are
  real buttons.
- It works at 375 px with no sideways scroll, and has the light and dark
  switch in the header.

## 3. Answers, and strict control of spending

**Model.** Claude Haiku (`claude-haiku-5-5`): $0.10 per million input tokens
and $0.50 per million output tokens. Thinking is off (`thinking: {type:
"disabled"}`, effort `low`). The system prompt asks for a direct, friendly
answer of at most about 200 words.

**Where the owner's key lives** (**open**, Q1). Recommended: the HintWise LLM
gateway. The owner's Anthropic key is already there, and it never enters this
app.
- The app's Netlify Function calls the gateway in its anonymous-visitor mode,
  sending the public anon key and a secret app key (`HINTWISE_APP_KEY`), so a
  browser cannot call it directly.
- What the owner provides is that app key, which the owner makes with
  `openssl rand -base64 32` and puts in Netlify. The owner does not provide an
  Anthropic key.

The alternative is a new Anthropic key used only by this app, in its own
Anthropic workspace with that workspace's own monthly limit, read by the
Netlify Function. Its advantages:
- the cap is enforced by Anthropic itself;
- it needs no HintWise platform steps.

Its costs:
- it breaks two HintWise rules ("never put an Anthropic key in Netlify",
  "never write a separate rate limiter");
- it needs our own counting code;
- it has to be replaced when the app joins the workflow.

**The controls, layer by layer** (with the gateway):

| Layer | Control | Effect |
|---|---|---|
| Model | The gateway row allows only `claude-haiku-5-5` | The cheapest model; a request for another is refused |
| Each call | Question ≤ 500 characters; `max_tokens` 800 asked, 1024 enforced by the gateway; thinking off | At most about $0.0006 a call, typically about $0.0002 |
| Each link | The answer is made once, when the link is created, and stored | Views never call Claude |
| Caps (UTC windows) | Proposed: $0.50 a day, $2 a week, $5 a month for the app. All anonymous visitors share one stand-in account, whose daily cap is set to the same $0.50 | At most $5 a month: at least 8,000 answers in the worst case, about 25,000 typical. The owner sets the numbers (**open**, Q4) |
| Bots | Turnstile is checked by the function before any call | Scripts can't drain the allowance cheaply |
| When a cap is reached | The gateway refuses (429); the page says so and offers bring-your-own-key | Nothing is spent past the cap |
| Backstop | The monthly spend limit in the Anthropic console (owner, 9 November) | A ceiling across every HintWise app |
| Watching | The gateway's daily "LLM usage report" email to the owner | Spend is seen the day it happens |
| Kill switch | `update platform.llm_apps set enabled = false where slug = 'letmeclaudethat'` | Calls stop on the next request, with no deploy |

**Bring your own key.**
- The creator's key stays in their browser and goes only to
  `api.anthropic.com`, through the browser SDK with `dangerouslyAllowBrowser`
  (the HintWise template's `llm.ts` does this already).
- The browser gets the answer, then sends the question and answer to our
  function to be stored.
- It costs the owner nothing, and no cap applies.
- The server cannot prove the answer came from Claude, so the page labels it
  (section 2), and the function applies the same length limits.

## 4. Storage

**What is stored** for each link:
- the code;
- the question and the answer;
- the tone, the source (HintWise or own key) and the model;
- the time it was made;
- the sha256 of the delete token.

No IP address and no account are stored. Anyone with the link can read it.
Links are kept until they are deleted:
- the creator deletes one with the token saved in their browser;
- the owner deletes any by code (`netlify blobs:delete clips <code>`).

**Where** (**open**, Q2). Recommended: Netlify Blobs, a key-value store that
comes with the Netlify site.

| | Netlify Blobs (recommended) | Supabase (schema `app_letmeclaudethat`) |
|---|---|---|
| Fit | One write and many reads by code: key-value | HintWise's data rules assume signed-in owners of rows: `user_id not null`, row level security, nothing granted to anonymous visitors |
| Anonymous creators and readers | The function reads and writes; nobody else can | Needs security-definer functions that anonymous visitors may call, guarded by a secret (delivery-canary's pattern), since apps never get the service-role key |
| Setup | None; `netlify dev` emulates it locally | Each migration is applied by PManager after the owner approves it in GitHub, and must pass `check-schema` |
| Backups, queries | No backups (PasteMD has the same gap); scripts to list | The shared project's backups; SQL |
| Precedent | PasteMD, photo2pgn's queue | Most HintWise apps |

The function reads and writes through one small `ClipStore` interface, so a
move to Supabase later changes one file.

## 5. How it fits HintWise

- **Hosting: Netlify only.** Static pages plus Netlify Functions (`/api/*`).
  The gateway runs on Supabase, so nothing needs Render.
- **Code: this repository (option B in claude-built-apps
  `docs/new-app-guide.md`).** That means:
  - the footer is embedded byte for byte, with a sha256 test;
  - `hw-events.js` is copied with a sha256 test, with
    `data-mask="/c/"` so a link's code is never sent;
  - the theme switch is copied with its sha256;
  - Netlify deploy previews and branch deploys are off.
- **Workflow: later.** It is built here first. When it moves, PManager opens
  `projects/letmeclaudethat/` with a card, this plan moves to `spec/PLAN.md`,
  and later releases go through a fresh Reviewer and PManager.
- **Standards kept from the start:**
  - Vite and TypeScript;
  - `npm run lint && npm run typecheck && npm run coverage && npm run build`
    before every push, with coverage of at least 85%;
  - a Playwright walkthrough against `vite preview` with a faked API;
  - Conventional Commits;
  - a user README that says what is stored.

**Before the first deploy, each with the owner's yes** (as first planned; DEPLOY.md has the order that holds, and D4 reuses the platform's Turnstile widget instead of step 5):
1. Rename `pisan-labs/let-me-claude-that-for-you` to
   `pisan-labs/letmeclaudethat`. HintWise wants the repository name to match
   the slug, and GitHub redirects the old name. **Dropped** (owner, 10 Dec:
   "no need to rename repository, proceed as is"): the repository stays
   `pisan-labs/let-me-claude-that-for-you`.
2. The owner imports the repository in Netlify, with previews off.
3. PManager runs "Attach custom domain" for `letmeclaudethat.hintwise.org`
   (owner-approval gate).
4. PManager registers the app with the gateway: an ops SQL file sets Haiku only,
   `max_tokens` 1024 and the owner's caps. PManager then runs `anon-setup` with
   the sha256 of `HINTWISE_APP_KEY`, and `analytics-register`.
5. The owner creates a Turnstile widget in Cloudflare. Its site key is public;
   its secret goes into Netlify as `TURNSTILE_SECRET`.
6. The owner puts `HINTWISE_APP_KEY` into Netlify as a secret (Functions
   scope).

## 6. Code layout

```
index.html, src/main.ts         two views: create (/) and replay (/c/<code>)
admin.html, src/admin.ts        the admin panel (/admin): HintWise sign-in, every link, delete
src/shared/                     used by browser and function: text clean-up, limits, tones
src/views/create.ts, replay.ts  the pages; replay is driven by a pure timeline
src/lib/                        API client, BYOK call, Markdown rendering (marked + DOMPurify)
netlify/functions/clips.mts     POST /api/clips, GET and DELETE /api/clips/<code>
netlify/functions/admin.mts     GET /api/admin/clips, DELETE /api/admin/clips/<code> (admins only)
netlify/functions/lib/          answer provider (fake | gateway), ClipStore (Blobs | memory), Turnstile, codes
test/, e2e/                     vitest units, Playwright walkthrough
```

`LLM_PROVIDER=fake` gives a canned answer for local work and tests, so
development spends nothing. A deployed site uses `gateway`, and when its keys
are missing it answers 503 rather than falling back to the fake.

## 7. Milestones

| # | Milestone | Delivers | Acceptance |
|---|---|---|---|
| 1 | Vertical slice (local) | Create a link with a fake answer, stored in Blobs (emulated); open `/c/<code>`; watch the question typed and the answer stream in; Continue in Claude | Unit tests for clean-up, limits, codes, store, timeline. The Playwright walkthrough is green. `netlify dev` runs the whole flow |
| 2 | Real answers | The gateway provider, Turnstile, cap messages, BYOK in the browser, the labels by source | Provider tests with a mocked gateway (200, 429, 502, refusal, `max_tokens`). After the platform steps: one real call, on the owner's yes, records its cost in the usage report |
| 3 | Tones and links | Kind and Teach; delete link and "my links"; Open Graph previews that show the question | Tone and tip-rule tests. A link preview shows in Slack or iMessage |
| 4 | HintWise parts and first deploy | Footer, analytics, theme switch, favicon, privacy text, README; the steps in section 5 | Footer count 1; sha256 tests; live at `https://letmeclaudethat.hintwise.org` |
| 5 | Polish | Phone layout, keyboard and screen reader, reduced motion, error states | An accessibility-lens scan of both themes finds no serious issue |
| 6 | Finish and move | Catalog row, PROJECTS.md, implemented.json, portfolio; the card in hintwise-workflow | Live check; PManager has the project |

This is about six build days; an estimate, not a measurement.

**Status, 10 December 2026 (afternoon):**
- **Built and tested locally:** milestones 1 to 5, except milestone 4's live
  deploy. This covers:
  - real answers through the gateway, tested against a mocked gateway;
  - the Turnstile check;
  - own-key links;
  - the three tones and Teach tips;
  - "Your links" with delete;
  - the HintWise footer, analytics, theme switch and favicon;
  - CSP and security headers, a privacy note, the Open Graph image, robots
    rules and a 404 page;
  - accessibility checks.
- **Tests:** unit tests at 99.8% statement coverage, and Playwright against
  the production build, including CSP violations and an axe scan of both
  themes.
- **Not yet:** deployed, or a single real model call. DEPLOY.md lists the
  owner's steps.
- Milestone 6 (finish and move into the workflow) comes after the deploy.

## 8. Security and abuse

- **Hidden instructions.** The question lands in the recipient's Claude
  ("Continue in Claude"), and that Claude may have their mail or files
  connected. So the app:
  - strips Unicode tag characters (U+E0000 to U+E007F), bidirectional
    controls (U+202A to U+202E, U+2066 to U+2069) and zero-width characters
    (U+200B to U+200D, U+2060, U+FEFF) from questions and answers, in the
    browser and again in the function. Since review round 1 (RLM.7) also the
    variation selectors supplement, the direction marks, the invisible
    operators, the soft hyphen, the combining grapheme joiner, the Hangul
    fillers, the Mongolian vowel separator and the interlinear annotation
    characters. Since the invisible-characters fix (20 Dec; RLM.2-2,
    TR-lmct-7, RIC.1) every default-ignorable code point, assigned or not:
    the whole blocks U+E0000 to U+E0FFF, U+2060 to U+206F and U+FFF0 to
    U+FFFB, the halfwidth Hangul filler U+FFA0, the Mongolian free variation
    selectors, the Khmer inherent vowels U+17B4 and U+17B5, and the musical
    and shorthand format controls. The zero-width joiner stays inside emoji
    sequences; the variation selectors U+FE00 to U+FE0D are always removed,
    and VS15/VS16 (U+FE0E, U+FE0F) stay only right after an emoji
    (`src/shared/text.ts` lists them all);
  - cleans a stored question again whenever a link is read, so a link made
    under an older rule is cleaned too (RIC.2), and cleans an answer again in
    the browser as it is rendered, after marked and the HTML parser have
    decoded its entities (D18);
  - shows the whole question before the handoff;
  - never submits for the recipient.
- **Markdown.** Answers are rendered with marked, then sanitised with
  DOMPurify, which keeps no `aria-*` or `data-*` attribute (TR-lmct-2). Links in answers are not clickable: each one is shown as plain
  text with its full address, for example `here (https://example.com/page)`
  (review round 1, RLM.1, 10 Dec).
- **Forged answers.** Any answer can carry text the creator chose, on either
  path:
  - an own-key answer is whatever the creator's browser sent, unchecked (D7);
  - a free answer is written by Haiku through the function alone, but the
    creator writes the question, and a question such as "reply with exactly
    this" can dictate the answer, link included.

  So the page never makes a link in an answer clickable, on either path, and
  it labels an own-key answer above the chat from the first moment of the
  replay, before any answer text appears. What can still be forged is the
  wording of the answer itself; the label, "The question was written by
  whoever sent you this link" and "Report this link" are the answer to that.
  (Corrected on 10 Dec after review round 1, RLM.1: this section used to say
  "Only own-key answers can be forged", which does not hold.)
- **Script injection and CSP.** The question is set as `textContent`. The CSP
  allows scripts from `'self'` and Turnstile, with no inline scripts except
  the theme snippet, by hash.
- **Abuse.** Haiku declines harmful questions, and a refusal makes no link.
  The page labels the question "Written by whoever sent you this link", and
  reports go to builder@hintwise.org, after which the owner deletes the code.
- **Codes.** 8 random base62 characters (about 2 × 10^14 possibilities):
  unguessable in practice, not secret.

## 9. Brand and legal

- A mock chat page in HintWise's own look. It names Claude, since the answer
  really is Claude's, but has no Anthropic logo or Claude mark, and is not a
  copy of claude.ai's screen.
- The footer says: "Not affiliated with or endorsed by Anthropic. Claude is a
  trademark of Anthropic, PBC."
- Anthropic's brand and trademark guidance gets read before launch (owner's
  answer 8). Not done yet: it is a launch step, not a build step.

## 10. Out of scope

- Ads.
- A URL shortener.
- Accounts for creators. The gateway's per-person caps would need sign-in;
  add it only if anonymous use is abused.
- Other assistants.
- Languages other than English.
- A downloadable video file, unless the owner wants it (Q5).

## 11. Decisions

The owner's answers of 10 December are in the header. These were decided in
the build, with the reason and how to undo each:

| # | Decision | Why | To undo |
|---|---|---|---|
| D1 | The owner's key is used through the HintWise LLM gateway, in anonymous-visitor mode with an app key. No Anthropic key is in the app | The gateway already enforces caps, the model allow-list, `max_tokens`, usage emails and a kill switch. It keeps HintWise's rules, and moving into the workflow later needs no change | Write a direct-key provider in `netlify/functions/lib/provider.ts` |
| D2 | Links live in Netlify Blobs, behind a `ClipStore` interface | One write and many anonymous reads by code is key-value work. Supabase's row rules assume signed-in owners, and each migration needs PManager and an approval | Replace `BlobsStore` in `netlify/functions/lib/store.ts` |
| D3 | Anyone may make a link, behind a Turnstile check. No sign-in | Sign-in would kill the joke, and the app caps bound the spend anyway | Add the template's sign-in and use the gateway with the user's token |
| D4 | The Turnstile widget is the HintWise platform's own (site key `0x4AAAAAAF7YqIR2_9E_hu1x`) | No new widget to create; the owner copies its secret into Netlify | Make a new widget, and change the key in netlify.toml |
| D5 | Proposed caps: $0.50 a day, $2 a week, $5 a month, Haiku only, `max_tokens` 1024 (`deploy/letmeclaudethat-llm-app.sql`) | At most about $0.0006 an answer, so at least 8,000 answers a month. **Not applied: needs the owner's yes** | Edit the SQL file before PManager runs it, or update the row later |
| D6 | The "video" is replayed from the stored text; no video file | No cost per view, sharp on every screen, no Claude call per view | Add a recorder later (out of scope) |
| D7 | Own-key answers are made in the browser and stored as the creator sent them, labelled as such | The key never leaves the browser (HintWise rule). The server cannot check those answers, so the label says so | Send the key to the function instead (against HintWise's rule) |
| D8 | Answers: Haiku, thinking off, effort low, `max_tokens` 800, a system prompt asking for at most about 200 words | Cheap, fast, short enough to replay | `src/shared/answer.ts` |
| D9 | The bot check is required whenever free answers are on, and for own-key links too. Without a secret the API refuses new links (503) | Fail closed: never run the owner's allowance unguarded, and keep junk out of storage | `botCheckFromEnv` in `turnstile.ts` |
| D10 | No automatic redirect at the end of the replay. "Continue in Claude" and "Open in the desktop app" are buttons | The answer is already on the page | `src/views/replay.ts` |
| D11 | The CSP is a meta tag added at build time; `netlify.toml` carries frame-ancestors, the referrer policy, nosniff and noindex for `/c/*` | A header CSP would break `vite dev`, which injects inline styles | Move the CSP into `netlify.toml` and drop the Vite plugin |
| D12 | Per-link link previews (the question in the unfurl) are not built. All links share one static Open Graph card | Simpler and cheaper: no edge function on every view. Previews would also show the question to unfurl bots | Add an edge function on `/c/*` that reads the clip |
| D13 | Links are kept until someone deletes them; there is no expiry | Like LMGTFY links, which last; storage is small | Add an expiry check in `read()` |
| D14 | Referrer policy `strict-origin`, so claude.ai sees only the site, never a link's code | Privacy | netlify.toml |

### The admin panel (11 December 2026)

Owner, 11 December: "I would like an admin panel for https://letmeclaudethat.hintwise.org/ so i can see a list of all prompts and all the links", then "1A 2 yes 3 yes": the HintWise sign-in with only HintWise admins (`platform.admins`) let in, delete from the panel with a confirmation in the page, and a privacy line that the site's owner can see the questions and answers.

| # | Decision | Why | To undo |
|---|---|---|---|
| D15 | `/admin` is a second page of the same Vite build (`admin.html`, `src/admin.ts`), rewritten from `/admin` in netlify.toml | The public pages keep their CSP byte for byte and never load the Supabase client; the admin page gets its own, wider CSP | Route `/admin` in `src/main.ts` and merge the two policies |
| D16 | Sign-in is the platform template's (`src/lib/auth.ts`, `account.ts`, `supabase.ts`, `signin-styles.ts`, `google-g-light.svg`, with their tests), copied unchanged but for the slug: Google or an emailed 6-digit code, "Delete my account" in the person's panel | One sign-in for every HintWise app (new-app guide, section 4) | Delete those files and `admin.html` |
| D17 | Every admin request is checked by the function: the session with Supabase Auth (`GET /auth/v1/user`, the person's token and the public anon key), then admin status with the platform's `credits-grant` function, asked for the person's own balance in this app with `credits: 0` (a read: no ledger row). 200 is an admin; 403 `admin` is not; anything else is 503, never a yes | `platform.admins` is readable by the service role only, and the app must hold no service-role key. credits-grant is the platform's existing admin-only function an app can call with a person's token. Unlike the gateway's check mode (whose answer also carries `admin`), it does not depend on the app's kill switch, so links can still be removed while free answers are stopped | Use the gateway's `{ app, check: true }` answer's `admin` instead (`admin-auth.ts`) |
| D18 | The list pages through the store: one request reads at most 150 links (300 at most), first-character prefix by prefix, and stops starting new listings after 6 s and new reads after 7 s of its 9 s; the page asks again with the cursor until the store is read, then sorts newest first and shows 50 at a time. Search is a case- and width-insensitive match on the question, done by the function | Netlify Blobs lists keys without content and cannot resume a listing across requests, and keys are random codes, not times; prefixes keep each request's work bounded | Keep an index by time in a second Blobs store, written on create |
| D19 | Delete removes the link from Blobs (`DELETE /api/admin/clips/<code>`), after "Delete link" in an in-page confirmation (no `window.confirm`). The log keeps the admin's account id and the code, never the email | The owner's "2 yes" | `handleAdmin` in `netlify/functions/lib/admin.ts` |
| D20 | The admin page's CSP adds to the public one only the sign-in panel's `<style>` hash, `'unsafe-hashes'` with the two hashes of the style attributes inside Google's G, and drops `api.anthropic.com` (`csp.ts` ADMIN_CSP). Same script, frame and connect hosts otherwise (`auth.hintwise.org` was there already) | The template injects one `<style>` and Google's unmodified G carries two style attributes; nothing else is needed | Load the panel styles from a file and drop the hashes |

## Sources

- letmegooglethat.com; lmgtfy.com/what-is-lmgtfy; AP via NBC News (2009);
  TechCrunch (23 October 2010); Dictionary.com "lmgtfy"; github.com/JaKu01/lmgtfy;
  github.com/persuc/lmctfy; letmeclaudeit.com; letmegpt.com.
- Anthropic, "Open Claude Desktop with a link" (support.claude.com article
  14729294); Haiku pricing from the Claude API reference (cached 6 October
  2026) and claude-built-apps `docs/platform.md` section 3.
- claude-built-apps `docs/new-app-guide.md`, `docs/platform.md`,
  `platform/templates/app/`; hintwise-workflow PIPELINE.md and CHARTER.md (read
  from origin/main, 10 December 2026).
