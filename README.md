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
  came from, the model, and when it was made. It is kept in Netlify Blobs,
  Netlify's storage for this site.
- **Not stored:** your name, an account, your IP address or your API key.
- **Who can read it:** anyone with the link. Search engines are asked not to
  index links. The site's owner can see the questions and answers in all
  links, and can delete any link (the admin panel, below).
- **Deleting:** the browser that made a link can delete it ("Delete this link",
  or the list of links you made). To have any link removed, write to
  builder@hintwise.org with its address, or use "Report this link".
- **Your own key** stays in your browser, and only if you tick "Remember my
  key". It goes only to api.anthropic.com.

## The admin panel

`https://letmeclaudethat.hintwise.org/admin` lists every stored link, newest
first: the question, the start of the answer, the tone, when it was made,
whether the answer was free (HintWise) or made with the creator's own key,
and the link. You can search the questions and delete a link for everyone
(the page asks you to confirm first).

- **Who can use it:** HintWise admins only (`platform.admins`, changed with
  the claude-built-apps Supabase admin workflow, command `admin`). Sign in
  with the HintWise sign-in at the top right: Google, or a 6-digit code by
  email. Anyone else sees a sign-in prompt or "not a HintWise admin", and the
  API gives them 401 or 403 with no links.
- **How it is checked:** on every request, the function asks Supabase Auth
  whether the session token is valid, then asks the platform's
  `credits-grant` function, which only answers an admin, for the person's own
  balance (a read that changes nothing). The page's own word is never taken.
- **Your HintWise account:** signing in uses the one HintWise account shared
  by every HintWise app (Supabase Auth, US East). This app keeps nothing about
  you there. "Delete my account", in the panel under your name, deletes that
  account and what every HintWise app keeps for it.
- **Big stores:** the function reads the store a share at a time within its
  time limit, and the page keeps asking until it has every link. After 40
  requests in one go (about 6,000 links) it stops and offers "Read on".
- It is kept out of search engines (`noindex`) and is not linked from the
  site.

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
- **The admin API:** `netlify/functions/admin.mts`, with its logic in
  `netlify/functions/lib/admin.ts` (listing and delete) and
  `admin-auth.ts` (the session and admin checks). The page is `admin.html`
  and `src/views/admin.ts`; the sign-in files in `src/lib/` (`auth.ts`,
  `account.ts`, `supabase.ts`, `signin-styles.ts`, `google-g-light.svg`)
  are copies of claude-built-apps `platform/templates/app/src/lib/`.
  Sign-in only works on `*.hintwise.org`, so locally the admin page is
  checked with the Playwright spec (`e2e/admin.spec.ts`, sign-in faked).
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
- **CSP:** `csp.ts`. It is added to the built pages as a meta tag, so the dev
  server keeps working. The admin page has its own (`ADMIN_CSP`): the public
  one plus the sign-in panel's style hashes.
- **Tests and your shell:** the template's sign-in tests expect no
  `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` in the environment. If your
  shell sets them for another project, run
  `env -u VITE_SUPABASE_URL -u VITE_SUPABASE_ANON_KEY npm run check`.
