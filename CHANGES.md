# Changes

2026-12-10 [plan] Researched letmegooglethat.com and existing Claude clones; drafted PLAN.md for Let Me Claude That as a HintWise app; 8 owner questions open.

2026-12-10 [scope] Owner: real Haiku answers from the start, own-key option, strict caps, this repo, built here first; PLAN.md v2 (gateway, Blobs, replayed video).

2026-12-10 [decision] No owner answer after 15 min: proceeding on PLAN.md section 11 recommendations (gateway, Blobs, anyone+Turnstile, replayed video); caps await the owner.

2026-12-10 [code] Milestone 1 slice: create link, fake answer, Netlify Blobs, /c/<code> replay, handoff to claude.ai; 75 unit and 5 e2e tests pass; verified under netlify dev.

2026-12-10 [note] netlify dev retries a 403/404 at .html, .htm, /index.html, /index.htm and keeps the last reply; pathCode() maps those back to the code.

2026-12-10 [code] Milestones 2-5 built: gateway provider (app-key mode), Turnstile, own-key links, tones and Teach tips, my-links, footer, analytics, CSP, privacy note, OG image, 404.

2026-12-10 [decision] D1-D14 in PLAN.md section 11: gateway, Netlify Blobs, anonymous + Turnstile (platform widget), replayed video, no end redirect, build-time CSP meta, no expiry.

2026-12-10 [doc] DEPLOY.md and deploy/letmeclaudethat-llm-app.sql: owner and Plabs steps to go live; caps proposed ($0.50/$2/$5), not applied. Nothing deployed or pushed.

2026-12-10 [note] Fixed: [hidden] lost to button display rules (CSS); netlify serve gives netlify.toml env priority over the shell; SDK 1.19 sends the key as Authorization Bearer.

2026-12-10 [code] The 429 cap message names its scope in plain words (day, week, month), with the reset day when it is not today (new-app guide 7). CI added: check and e2e on Node 22.

2026-12-10 [doc] HANDOFF.md for PManager: card, inbox items, release item, deviations, registry row. DEPLOY.md reordered (merge, then import with env vars); Plabs is now PManager.

2026-12-10 [fix] RLM.1: links in answers show as plain text with the full address on every path; the own-key label shows above the chat from the start; PLAN section 8 corrected.

2026-12-10 [fix] RLM.2: deep list/quote nesting falls back to plain text, a throwing replay event no longer stops Skip, and the answer is parsed once per page, not per frame.

2026-12-10 [fix] RLM.9: the answer sanitiser is an allow-list of tags and attributes (no id, name, textarea, select); the byok.ts comment no longer says keys are shared between apps.

2026-12-10 [fix] RLM.3: the bot check accepts only tokens solved on letmeclaudethat.hintwise.org for the action create-link (not checked with the fake provider).

2026-12-10 [fix] RLM.4: a 9 s budget per new link: siteverify 3 s, the gateway gets what is left less 1 s for the store, no paid call under 2 s; the store is read before paying.

2026-12-10 [fix] RLM.5: when the gateway refuses the app (401 auth, 403 app), the API answers 503 not-configured and the page offers the own-key path instead of "try again".

2026-12-10 [fix] RLM.6: GET /api/clips/<code> answers cache-control no-store, so a deleted link stops working at once, as the page says.

2026-12-10 [fix] RLM.7: cleanText also removes variation-selector smuggling, direction marks, invisible operators, fillers and the like; ZWJ emoji such as families stay whole.

2026-12-10 [fix] RLM.8: an own-key answer is kept in the page when saving its link fails, and reused for the same question, so Anthropic is not asked (and paid) twice.

2026-12-10 [doc] DEPLOY.md step 1 (rename) dropped: owner, 10 Dec, "no need to rename repository, proceed as is"; later steps, HANDOFF and PLAN name pisan-labs/let-me-claude-that-for-you.

2026-12-10 [fix] Acceptance F1: `netlify dev` gets an empty Turnstile site key ([context.dev.environment]), so a link can be made on localhost with the fake provider; production keeps the platform key. README says to install the Netlify CLI on its own.

2026-12-10 [fix] Acceptance F2: with reduced motion, the replay also lists the tone's four step captions as an ordered list ("The steps") above the end state.

2026-12-11 [code] Owner, 11 Dec: the function's time budget comes from the site env `FUNCTION_BUDGET_MS`, read per request: unset gives 9000; a whole number from 3000 to 25000 is used; anything else is ignored (9000, a log warning), never clamped. The end caption now names the real time Claude took (`answerMs`, timed around the gateway call, or in the browser for own-key answers, validated 0 to 180000 ms on write and read), with "under a second" below 1 s; links made before this have no time, so their caption has no number ("That's all it took."), not the viewer's watching time (PLAN D15). The page sets no time-out on its request, so it needed no change.
