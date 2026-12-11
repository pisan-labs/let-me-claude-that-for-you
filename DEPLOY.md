# Deploying Let Me Claude That

Everything in this repository is ready. The steps below belong to the owner,
or to PManager (called Plabs in claude-built-apps `docs/new-app-guide.md`)
after the owner's yes. None of them has been run. They follow that guide for
an app in its own repository (option B). HANDOFF.md puts them in the
HintWise pipeline.

Target: `https://letmeclaudethat.hintwise.org`, a Netlify site built from
the `main` branch of this repository, `pisan-labs/let-me-claude-that-for-you`,
with no Render service. Once the site exists, every
merge to `main` deploys.

## Before the first deploy

Platform setup. Each step either changes nothing that is live yet, or waits at
the owner-approval gate in GitHub.

| # | Step | Who | Why |
|---|---|---|---|
| 1 | Dropped: the repository keeps its name, `pisan-labs/let-me-claude-that-for-you` (owner, 10 Dec: "no need to rename repository, proceed as is"). The number is kept so later step numbers stay as cited | None | The rename to the slug was planned for the HintWise rule; the owner waived it |
| 2 | Confirm or change the caps in `deploy/letmeclaudethat-llm-app.sql` ($0.50 a day, $2 a week, $5 a month) | Owner's yes (T3) | The owner decides the numbers (new-app guide, section 7, Spending limits) |
| 3 | Copy that file to claude-built-apps `platform/supabase/ops/` and run it with Supabase admin `sql` | PManager, owner's approval in GitHub | Registers the app with the gateway: Haiku only, `max_tokens` 1024, the caps |
| 4 | Make the app key: `openssl rand -base64 32`. Keep it for step 9. Send PManager only its sha256: `printf %s "$KEY" \| shasum -a 256` | Owner | The function proves itself to the gateway with it; the gateway stores only the hash, which appears in a public log, so the key must be random |
| 5 | `anon-setup letmeclaudethat --key-sha256=<hash from step 4>` | PManager, owner's approval in GitHub | Lets the function call the gateway for visitors who are not signed in. `anon-off letmeclaudethat` undoes it |
| 6 | `analytics-register letmeclaudethat https://letmeclaudethat.hintwise.org` | PManager, owner's approval in GitHub | Counts visits, cookieless |
| 7 | In Cloudflare Turnstile, check that the widget whose site key is `0x4AAAAAAF7YqIR2_9E_hu1x` allows `hintwise.org` (which I believe covers its subdomains; I have not checked this widget), or add `letmeclaudethat.hintwise.org`. Copy the widget's secret for step 9 | Owner | The page uses that public site key (netlify.toml); the function verifies tokens with the secret, and accepts only tokens solved on `letmeclaudethat.hintwise.org` for the action `create-link` |

## The first deploy

| # | Step | Who | Why |
|---|---|---|---|
| 8 | Merge the pull request, after Reviewer's APPROVE and the release criteria | PManager | There is no Netlify site yet, so the merge deploys nothing |
| 9 | Import the repository `pisan-labs/let-me-claude-that-for-you` in Netlify as a new site named `letmeclaudethat`. On the import screen, before the first build, add the environment variables: `LLM_PROVIDER=gateway`, `HINTWISE_APP_KEY` (step 4) and `TURNSTILE_SECRET` (step 7). Mark the last two secret and scope them to Functions where the plan allows. If the screen does not offer variables, add them right after the import and trigger one deploy | Owner (needs the owner's Netlify login) | The import's build is the first production deploy, and the app's deploy of the day |
| 10 | Turn off deploy previews and branch deploys (Site configuration, Build and deploy, Branches and deploy contexts) | Owner | Every build costs credits; docs-only commits can say `[skip netlify]` |
| 11 | "Attach custom domain" for `letmeclaudethat.hintwise.org` on the site | PManager, owner's approval in GitHub | The address: a DNS-only CNAME and the certificate |

The app needs:
- since the admin panel (11 Dec), a sign-in label: see "The admin panel"
  below;
- no database migration;
- no Render service.

Links live in Netlify Blobs, which comes with the site.

## The admin panel (`/admin`)

The site is live, so these come after the first deploy. Merge the app's
admin pull request only after steps A1 to A3, or the page shows sign-in
buttons whose email code is refused. None of them has been run.

| # | Step | Who | Why |
|---|---|---|---|
| A1 | Merge `feat/platform-letmeclaudethat-sign-in-label` in claude-built-apps (it adds `letmeclaudethat` to `EXTERNAL_APP_LABELS` in `platform/src/signin/validate.ts`) | PManager, after its review | sign-in-link only sends codes for, and delete-account only answers, the apps on that list (new-app guide, section 4) |
| A2 | Supabase admin workflow: `deploy-function sign-in-link`, then `deploy-function delete-account` | PManager, owner's approval in GitHub | The label takes effect only in the deployed functions. Google sign-in works without it; the emailed code and "Delete my account" do not |
| A3 | Supabase admin workflow: `admin` with arg `list` (read the count), and if the owner's account is not there, `admin` with arg `add` and the owner's address in the `email` input (masked in the log). The account must have signed in to a HintWise app once | PManager, owner's approval in GitHub | Only `platform.admins` get the panel. `list` prints only a count, so if in doubt run `add`, which changes nothing for an admin already there |
| A4 | Check that `platform.llm_apps` has the `letmeclaudethat` row (DEPLOY step 3 made it) | PManager | The admin check reads the owner's balance in this app through credits-grant, which answers 404 for an app with no row; the panel then says the check could not be made. The row's `enabled` flag (the kill switch) does not matter here |
| A5 | Merge the app's pull request; Netlify deploys `main` | PManager, after Reviewer's APPROVE | One deploy |
| A6 | Live check: `curl -sI https://letmeclaudethat.hintwise.org/admin \| grep -i x-robots-tag` shows `noindex, nofollow`; `curl -s https://letmeclaudethat.hintwise.org/api/admin/clips` gives 401 `signed-out`; the owner opens `/admin`, signs in, sees the links | PManager, then the owner | A signed-out request must get nothing |

No new Netlify environment variable: the build reads the Supabase URL and
anon key from netlify.toml (public by design, the values in claude-built-apps
`platform/supabase.json`), and the function uses the same public values. There
is no service-role key anywhere in the app.

To take an admin's access away: `admin` with arg `remove` and their address.
The next request they make gets 403. "Delete my account" in the sign-in panel
on `/admin` also removes that account's admin row (`platform.admins` is
deleted with the account): an admin who uses it loses the panel until step A3
is run again for a new sign-in.

## Environment, in one place

| Variable | Where | Value |
|---|---|---|
| `VITE_TURNSTILE_SITE_KEY` | netlify.toml (build) | `0x4AAAAAAF7YqIR2_9E_hu1x`, public. A value in netlify.toml wins over the shell when the Netlify CLI builds |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | netlify.toml (build) | `https://auth.hintwise.org` and the platform's anon key, both public by design (the admin page's sign-in). Not secret |
| `LLM_PROVIDER` | Netlify site env | `gateway`. Unset means free answers return 503; own-key links still work |
| `HINTWISE_APP_KEY` | Netlify site env, secret | from step 4; at least 32 characters, or the function treats it as unset |
| `TURNSTILE_SECRET` | Netlify site env, secret | from step 7. Unset means every new link is refused (503) |

There is no Anthropic key anywhere in this app. Free answers use the owner's
key inside the gateway, and own-key answers use the creator's key in their
browser.

## After the deploy: the live check

Run these in order. Steps 1 to 4 cost nothing.

1. `curl -s https://letmeclaudethat.hintwise.org/ | grep -c data-site-footer` prints `1`.
2. `curl -sI https://letmeclaudethat.hintwise.org/c/AAAAAAAA | grep -i x-robots-tag` shows `noindex`.
3. `curl -s https://letmeclaudethat.hintwise.org/api/clips/AAAAAAAA` gives a 404 JSON answer, so the function and Blobs are up.
4. `curl -s -X POST https://letmeclaudethat.hintwise.org/api/clips -d '{"question":"test?"}'` gives 403 `bot-check`, so the bot check is on.
5. **One real link, on the owner's yes** (it spends about $0.0003 on the owner's key): open the site, make a link, open it, watch the replay. The next "LLM usage report" email should show one call for `letmeclaudethat`.
6. Time that first call (the function log names a time-out and how long it took). A new link has a budget of 9 s inside Netlify's default 10 s limit for synchronous functions (`FUNCTION_BUDGET_MS` in `netlify/functions/lib/handler.ts`): siteverify gets 3 s at most, 1 s is kept for the store, and the gateway gets the rest, about 5 to 8 s; with less than 2 s left, the gateway is not called. If the site's plan has a different limit, change the budget. If real answers come close, lower `ANSWER_MAX_TOKENS` in `src/shared/answer.ts`.
7. Delete the test link with "Delete this link".

## If something goes wrong

- **Stop the spending at once:**
  - the kill switch in `deploy/letmeclaudethat-llm-app.sql` (`enabled = false`), which takes effect on the next call with no deploy;
  - or remove `LLM_PROVIDER` from the site env and redeploy.

  Own-key links keep working either way.
- **Bad release:** in Netlify, Deploys, publish the previous deploy.
- **Remove a link someone reported:** "Delete" on `/admin`; or `netlify blobs:delete clips <code>` with the site linked, or in the Netlify UI, Blobs, store `clips`.
- **The admin panel says the check could not be made:** the function logs `admin: sign-in check ...` or `admin: admin check answered <status>`. 404 means no `letmeclaudethat` row in `platform.llm_apps` (step A4); 401 means the session expired (sign in again).
- **The bot check fails for everyone (Turnstile error 110200):** the widget does not allow the hostname (step 7). If the widget works but every link gets 403 `bot-check`, the token's hostname or action is not `letmeclaudethat.hintwise.org` and `create-link` (`netlify/functions/lib/turnstile.ts`).
