# Deploying Let Me Claude That

Everything in this repository is ready. These steps are the owner's, or
Plabs' after the owner's yes; nothing here has been run. They follow
claude-built-apps `docs/new-app-guide.md` for an app in its own repository
(option B).

Target: `https://letmeclaudethat.hintwise.org`, a Netlify site built from
this repository, with no Render service.

## Before the first deploy

| # | Step | Who | Why |
|---|---|---|---|
| 1 | Push this repository's `main` to GitHub. It is public. | Owner's yes | Netlify builds from GitHub |
| 2 | Rename `pisan-labs/let-me-claude-that-for-you` to `pisan-labs/letmeclaudethat`. Then run `git remote set-url origin git@github.com:pisan-labs/letmeclaudethat.git` in each clone | Owner (GitHub, Settings, General) | HintWise rule: the repository name is the slug. GitHub redirects the old name |
| 3 | Import the repository in Netlify as a new site named `letmeclaudethat`. Turn off deploy previews and branch deploys | Owner (needs the owner's Netlify login) | Every push builds and costs credits; docs-only commits can say `[skip netlify]` |
| 4 | Make the app key: `openssl rand -base64 32`. Put it in the site's environment as `HINTWISE_APP_KEY`, marked secret, Functions scope. Send Plabs only its sha256: `printf %s "$KEY" \| shasum -a 256` | Owner | The function proves itself to the gateway with it; the gateway stores only the hash |
| 5 | In the site's environment, set `LLM_PROVIDER=gateway` and `TURNSTILE_SECRET` (secret, Functions scope): the secret of the HintWise Turnstile widget, from Cloudflare, Turnstile | Owner | Free answers, and the bot check in front of them |
| 6 | In Cloudflare Turnstile, check that the widget whose site key is `0x4AAAAAAF7YqIR2_9E_hu1x` allows `hintwise.org`, which covers its subdomains. Otherwise add `letmeclaudethat.hintwise.org` | Owner | The page uses that public site key (netlify.toml). I believe a domain entry covers subdomains, but have not checked this widget |
| 7 | Copy `deploy/letmeclaudethat-llm-app.sql` to claude-built-apps `platform/supabase/ops/` and run it with the Supabase admin workflow (`sql`) | Plabs, after the owner's yes to the caps in it | Registers the app with the gateway: Haiku only, `max_tokens` 1024, the caps |
| 8 | `anon-setup letmeclaudethat --key-sha256=<hash from step 4>` | Plabs, owner's approval in GitHub | Lets the function call the gateway for visitors who are not signed in |
| 9 | `analytics-register letmeclaudethat https://letmeclaudethat.hintwise.org` | Plabs, owner's approval in GitHub | Counts visits, cookieless |
| 10 | "Attach custom domain" for `letmeclaudethat.hintwise.org` on the Netlify site | Plabs, owner's approval in GitHub | The address; a DNS-only CNAME and the certificate |

The app needs no sign-in label, no database migration and no Render service:
links live in Netlify Blobs, which comes with the site.

## Environment, in one place

| Variable | Where | Value |
|---|---|---|
| `VITE_TURNSTILE_SITE_KEY` | netlify.toml (build) | `0x4AAAAAAF7YqIR2_9E_hu1x`, public. A value in netlify.toml wins over the shell when the Netlify CLI builds |
| `LLM_PROVIDER` | Netlify site env | `gateway`. Unset means free answers answer 503; own-key links still work |
| `HINTWISE_APP_KEY` | Netlify site env, secret | from step 4; at least 32 characters |
| `TURNSTILE_SECRET` | Netlify site env, secret | from step 5. Unset means every new link is refused (503) |

There is no Anthropic key anywhere in this app: free answers use the owner's
key inside the gateway, and own-key answers use the creator's key in their
browser.

## After the deploy: the live check

Run these in order. Steps 1 to 4 cost nothing.

1. `curl -s https://letmeclaudethat.hintwise.org/ | grep -c data-site-footer` prints `1`.
2. `curl -sI https://letmeclaudethat.hintwise.org/c/AAAAAAAA | grep -i x-robots-tag` shows `noindex`.
3. `curl -s https://letmeclaudethat.hintwise.org/api/clips/AAAAAAAA` gives a 404 JSON answer, so the function and Blobs are up.
4. `curl -s -X POST https://letmeclaudethat.hintwise.org/api/clips -d '{"question":"test?"}'` gives 403 `bot-check`, so the bot check is on.
5. **One real link, on the owner's yes** (it spends about $0.0003 on the owner's key): open the site, make a link, open it, watch the replay. The next "LLM usage report" email should show one call for `letmeclaudethat`.
6. Time that first call. The function gives the gateway 8.5 s, inside Netlify's 10 s limit for synchronous functions. If real answers come close to that, lower `ANSWER_MAX_TOKENS` in `src/shared/answer.ts`, or raise the function timeout if the plan allows it. I am not sure what limit the current Netlify plan has.
7. Delete the test link with "Delete this link".

## If something goes wrong

- **Stop the spending at once:** the kill switch in `deploy/letmeclaudethat-llm-app.sql` (`enabled = false`), or remove `LLM_PROVIDER` from the site env and redeploy. Own-key links keep working either way.
- **Bad release:** in Netlify, Deploys, publish the previous deploy.
- **Remove a link someone reported:** `netlify blobs:delete clips <code>` with the site linked, or in the Netlify UI, Blobs, store `clips`.
- **The bot check fails for everyone (Turnstile error 110200):** the widget does not allow the hostname; see step 6.

## Moving into the HintWise workflow later

PManager opens `projects/letmeclaudethat/` in hintwise-workflow, with a card
that names the working session. PLAN.md moves to `spec/PLAN.md`, and the app
gets a row in `registry/apps.md` (Keeper). From then on, releases go through
a fresh Reviewer and PManager. Launch adds the catalog row, PROJECTS.md,
implemented.json, the Studio entry and the portfolio entry (PIPELINE.md,
Launch).
