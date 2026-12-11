# Let Me Claude That

Someone asked you something Claude could answer? Make a link that shows them
how. The link replays the question being typed into a chat and Claude's real
answer arriving, then offers to continue the conversation in Claude.

It is a HintWise app (`letmeclaudethat.hintwise.org`, not live yet), in the
spirit of Let Me Google That For You. It is not affiliated with or endorsed by
Anthropic. Claude is a trademark of Anthropic, PBC.

## How it works

- **You type the question** and pick a tone:
  - Snarky, the classic;
  - Kind, a friendly shortcut;
  - Teach, which adds tips on asking well.
- **Claude answers once,** when the link is made. The answer comes from
  HintWise's free allowance, a limited number each day on Claude Haiku, or
  from your own Anthropic key, sent from your browser straight to Anthropic.
- **The link replays it:** `claude.ai` typed into a mock address bar, the
  question typed into a chat, the answer streaming in. Opening the link never
  asks Claude again.

## What is stored, and how to delete it

- **For each link:** the question, Claude's answer, the tone, where the answer
  came from, the model, when it was made, and how long Claude took to answer. It is kept in Netlify Blobs,
  Netlify's storage for this site.
- **Not stored:** your name, an account, your IP address or your API key.
- **Who can read it:** anyone with the link. Search engines are asked not to
  index links.
- **Deleting:** the browser that made a link can delete it ("Delete this link",
  or the list of links you made). To have any link removed, write to
  builder@hintwise.org with its address, or use "Report this link".
- **Your own key** stays in your browser, and only if you tick "Remember my
  key". It goes only to api.anthropic.com.

## One honest limitation

"Continue in Claude" opens claude.ai with the question filled in, using the
`?q=` address that claude.ai accepts today. If claude.ai stops accepting it,
the button opens an empty chat, and you paste the question yourself.

## For developers

```bash
npm install
cp .env.example .env      # LLM_PROVIDER=fake: a canned answer, no model call, no cost
npm install -g netlify-cli # once: dev:full needs the Netlify CLI (not a devDependency)
npm run dev:full          # netlify dev: the app, the function and emulated Blobs on :8888
npm run check             # lint, typecheck, unit tests with coverage (85% minimum), build
npm run e2e               # Playwright against the production build: flows, CSP, accessibility
node scripts/make-og.mjs  # re-render public/og.png from scripts/og-card.html
```

- **The Netlify CLI** is installed on its own, not as a devDependency: it adds
  about 950 packages (300 MB) that CI, the tests and the build never use.
  Under `netlify dev` the Turnstile site key is empty (`[context.dev.environment]`
  in `netlify.toml`), so there is no robot check locally; Cloudflare refuses
  the platform key on `localhost`.
- **Records:** PLAN.md has the plan and the decisions, BRIEFING.md the scope,
  CHANGES.md the journal, DEPLOY.md the steps to go live, and HANDOFF.md the
  handoff to PManager for the move into the HintWise workflow.
- **The API:** `netlify/functions/clips.mts`. Its logic is
  `netlify/functions/lib/handler.ts`, a pure function with tests. Answers
  come from the HintWise LLM gateway (`gateway.ts`), and new links need a
  Turnstile check (`turnstile.ts`). Without a provider or a bot check, the
  API answers 503: it never falls back to the fake.
- **The replay:** `src/lib/timeline.ts` turns a question and an answer into
  timed events, and `src/views/replay.ts` draws them.
- **HintWise copies:** the footer (in `index.html`), `public/hw-events.js` and
  `src/lib/hw-theme.js` are byte-for-byte copies from claude-built-apps,
  pinned by sha256 in `test/hintwise.test.ts` and `test/theme.test.ts`. Never
  edit them by hand.
- **CSP:** `csp.ts`. It is added to the built page as a meta tag, so the dev
  server keeps working.
