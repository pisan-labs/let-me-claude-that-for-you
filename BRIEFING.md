# Briefing

## Scope

Let Me Claude That (`letmeclaudethat.hintwise.org`) is a HintWise app in the
spirit of Let Me Google That For You. A link replays a question being asked
of Claude and Claude's real answer arriving. The answer is made once, when the
link is created, and stored. PLAN.md has the plan.

## Key decisions

- 2026-12-10, owner:
  - the slug is `letmeclaudethat`;
  - the code lives in this repository (option B) for now;
  - it is built in this environment and moves into the HintWise workflow
    later;
  - real answers from the start, from Claude Haiku;
  - strict spending caps on the owner's key;
  - creators may use their own key;
  - Snarky, Kind and Teach tones;
  - the name "Claude" with a disclaimer, and Anthropic's guidance read before
    launch.
- 2026-12-10, decided in the build (PLAN.md section 11, D1 to D14):
  - the owner's key through the HintWise gateway;
  - Netlify Blobs for storage;
  - anonymous creators behind Turnstile, using the platform widget;
  - the "video" replayed from stored text;
  - no redirect at the end of the replay;
  - the CSP as a build-time meta tag.
- 2026-12-10: the move into the HintWise workflow is proposed in HANDOFF.md
  (a pull request from `build/letmeclaudethat`, a fresh Reviewer, PManager's
  release). PManager decides the path.
- Pending the owner:
  - the push of `build/letmeclaudethat` and its pull request, so PManager can
    read HANDOFF.md;
  - the caps (proposed $0.50 a day, $2 a week, $5 a month);
  - every deploy step in DEPLOY.md;
  - reading Anthropic's brand guidance before launch.

## Non-goals

- Any Anthropic key in this repository or in Netlify while the gateway is the
  route.
- Paid model calls during development without the owner's yes: tests use the
  fake provider.
- Ads, a shortener, creator accounts.
- Copying claude.ai's look, or using Anthropic's marks.
