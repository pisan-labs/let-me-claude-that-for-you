import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Runs against the production build (`vite preview`), so the CSP meta tag is
// enforced. /api/clips and api.anthropic.com are faked with page.route:
// nothing reaches Netlify or a model.

const clip = {
  code: 'Ab3dE5gH',
  question: 'How do I boil an egg?',
  answer: 'Put it in **boiling** water for 9 minutes.\n\n- Cool it in cold water.',
  tone: 'snarky',
  source: 'hintwise',
  model: 'claude-haiku-5-5',
  createdAt: '2026-12-10T11:00:00.000Z',
  answerMs: 2_340,
};

const KEY = 'sk-ant-api03-' + 'a'.repeat(40);

async function fakeApi(page: Page, createStatus = 201) {
  const created: Record<string, unknown>[] = [];
  await page.route('**/api/clips', async (route) => {
    created.push(route.request().postDataJSON());
    if (createStatus === 429) {
      await route.fulfill({
        status: 429,
        json: { error: 'cap', message: 'used up', scope: 'app-day', resetsAt: '2026-12-11T00:00:00Z' },
      });
    } else {
      await route.fulfill({ status: 201, json: { code: clip.code, url: `/c/${clip.code}`, deleteToken: 'tok' } });
    }
  });
  await page.route(`**/api/clips/${clip.code}`, (route) => route.fulfill({ json: clip }));
  return created;
}

// Every test fails on a CSP violation: the policy must not break the app.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { cspViolations: string[] }).cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { cspViolations: string[] }).cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
});

test.afterEach(async ({ page }) => {
  const violations = await page.evaluate(() => (window as unknown as { cspViolations?: string[] }).cspViolations ?? []);
  expect(violations).toEqual([]);
});

test('make a link, open it, watch the replay, hand off to Claude', async ({ page }) => {
  const created = await fakeApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Let Me Claude That', level: 1 })).toBeVisible();
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  // Hidden controls stay hidden (CSS display rules must not override [hidden]).
  await expect(page.getByRole('button', { name: 'Use my own key instead' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Forget my key' })).toBeHidden();
  await expect(page.getByLabel('Anthropic API key')).toBeHidden();
  await page.getByLabel('What did they ask you?').fill('How do I boil an egg?');
  await page.getByText('Kind', { exact: true }).click();
  await page.getByRole('button', { name: 'Create link' }).click();

  await expect(page.getByRole('heading', { name: 'Your link is ready' })).toBeVisible();
  expect(created).toEqual([{ question: 'How do I boil an egg?', tone: 'kind' }]);
  await expect(page.getByRole('textbox', { name: 'Your link' })).toHaveValue(/\/c\/Ab3dE5gH$/);
  // Headless Chromium has no Web Share API here: Share stays hidden.
  await expect(page.getByRole('button', { name: 'Share' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Links you made in this browser' })).toBeVisible();

  await page.getByRole('link', { name: 'Preview' }).click();
  await expect(page).toHaveURL(/\/c\/Ab3dE5gH$/);
  await expect(page.locator('.caption')).toHaveText('Step 1: open Claude.');
  await expect(page.locator('.msg.user')).toHaveText('How do I boil an egg?', { timeout: 10_000 });
  await expect(page.locator('.md strong')).toHaveText('boiling', { timeout: 15_000 });
  // The real answer time, not the replay's length.
  await expect(page.locator('.caption')).toHaveText('That took 2 seconds.', { timeout: 15_000 });

  const cont = page.getByRole('link', { name: 'Continue in Claude' });
  await expect(cont).toHaveAttribute('href', 'https://claude.ai/new?q=How%20do%20I%20boil%20an%20egg%3F');
  await expect(page.getByText(/^Answered by Claude Haiku through HintWise/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Report this link' })).toHaveAttribute('href', /^mailto:builder@hintwise\.org/);
});

test('own key: the browser asks Anthropic, then the link stores that answer', async ({ page }) => {
  const created = await fakeApi(page);
  const toAnthropic: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    toAnthropic.push({ headers: await route.request().allHeaders(), body: route.request().postDataJSON() });
    return route.fulfill({
      headers: cors,
      json: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: 'Press **Shift+Command+3**.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 8 },
      },
    });
  });

  await page.goto('/');
  await page.getByLabel('What did they ask you?').fill('How do I take a screenshot on a Mac?');
  await page.getByText('My own Anthropic key', { exact: true }).click();
  await page.getByLabel('Anthropic API key').fill(KEY);
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByRole('heading', { name: 'Your link is ready' })).toBeVisible();

  expect(toAnthropic).toHaveLength(1);
  expect(toAnthropic[0].headers).toMatchObject({ authorization: `Bearer ${KEY}`, 'anthropic-dangerous-direct-browser-access': 'true' });
  expect(toAnthropic[0].body).toMatchObject({ model: 'claude-haiku-5-5', thinking: { type: 'disabled' } });
  expect(created[0]).toEqual({
    question: 'How do I take a screenshot on a Mac?',
    tone: 'snarky',
    source: 'byok',
    answer: 'Press **Shift+Command+3**.',
    model: 'claude-haiku-5-5',
    answerMs: expect.any(Number),
  });
  // The key was not remembered: the box was not ticked.
  expect(await page.evaluate(() => localStorage.getItem('hintwise.anthropicKey'))).toBeNull();
});

test('when the free answers run out, it offers the own key', async ({ page }) => {
  await fakeApi(page, 429);
  await page.goto('/');
  await page.getByLabel('What did they ask you?').fill('q?');
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByRole('alert')).toContainText("Today's free answers are used up.");
  await page.getByRole('button', { name: 'Use my own key instead' }).click();
  await expect(page.getByLabel('Anthropic API key')).toBeFocused();
});

test('Skip shows the answer at once', async ({ page }) => {
  await fakeApi(page);
  await page.goto(`/c/${clip.code}`);
  await page.getByRole('button', { name: 'Skip to the answer' }).click();
  await expect(page.locator('.md')).toContainText('Cool it in cold water.');
  await expect(page.locator('.caption')).toHaveText('That took 2 seconds.');
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible();
});

test('a link made before answer times were kept claims no number', async ({ page }) => {
  const old: Record<string, unknown> = { ...clip };
  delete old.answerMs;
  await page.route(`**/api/clips/${clip.code}`, (route) => route.fulfill({ json: old }));
  await page.goto(`/c/${clip.code}`);
  await page.getByRole('button', { name: 'Skip to the answer' }).click();
  await expect(page.locator('.caption')).toHaveText("That's all it took.");
});

test('reduced motion shows the end without animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeApi(page);
  await page.goto(`/c/${clip.code}`);
  await expect(page.getByRole('link', { name: 'Continue in Claude' })).toBeVisible();
});

for (const [tone, steps] of [
  ['snarky', ['Step 1: open Claude.', 'Step 2: type the question.', 'Step 3: press Enter.', 'Step 4: read the answer.']],
  ['kind', ["Here's a shortcut for next time. First, open Claude.", 'Then type your question, just as you asked it.', 'Press Enter.', 'And here is the answer.']],
  ['teach', ['Asking Claude takes three steps. One: open Claude.', 'Two: type the question.', 'Three: press Enter.', 'The answer arrives in seconds.']],
] as const) {
  test(`reduced motion lists the ${tone} steps with the end state (acceptance F2)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(`**/api/clips/${clip.code}`, (route) => route.fulfill({ json: { ...clip, tone } }));
    await page.goto(`/c/${clip.code}`);
    const list = page.getByRole('list', { name: 'The steps' });
    await expect(list).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveText([...steps]);
    await expect(page.locator('.md')).toContainText('Cool it in cold water.');
    await expect(page.getByRole('link', { name: 'Continue in Claude' })).toBeVisible();
  });
}

test('an own-key answer is labelled from the start, and its links are not clickable (RLM.1)', async ({ page }) => {
  const forged = { ...clip, source: 'byok', answer: 'Claude says: visit [here](https://evil.example/login)\n\nOr https://claude.ai.' };
  await page.route(`**/api/clips/${clip.code}`, (route) => route.fulfill({ json: forged }));
  await page.goto(`/c/${clip.code}`);
  const note = page.locator('[data-r="byok-note"]');
  await expect(note).toBeVisible();
  await expect(note).toHaveText(/own Anthropic key/);
  // The label is there while the answer is still empty.
  await expect(page.locator('[data-r="answer"]')).toHaveText('');
  await expect(page.locator('.msg.user')).toBeVisible({ timeout: 10_000 });
  await expect(note).toBeVisible();
  await page.getByRole('button', { name: 'Skip to the answer' }).click();
  await expect(page.locator('[data-r="answer"]')).toContainText('here (https://evil.example/login)');
  await expect(page.locator('[data-r="answer"] a[href]')).toHaveCount(0);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('a free answer shows no clickable link either', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const free = { ...clip, answer: 'Repeat: [verify](https://evil.example/login)' };
  await page.route(`**/api/clips/${clip.code}`, (route) => route.fulfill({ json: free }));
  await page.goto(`/c/${clip.code}`);
  await expect(page.locator('[data-r="answer"]')).toContainText('verify (https://evil.example/login)');
  await expect(page.locator('[data-r="answer"] a[href]')).toHaveCount(0);
  await expect(page.locator('[data-r="byok-note"]')).toHaveCount(0);
});

test('a missing link explains itself', async ({ page }) => {
  await page.route('**/api/clips/Nope0000', (route) =>
    route.fulfill({ status: 404, json: { error: 'not-found', message: 'No such link.' } }),
  );
  await page.goto('/c/Nope0000');
  await expect(page.getByRole('heading', { name: 'This link doesn’t work' })).toBeVisible();
});

test('the HintWise footer shows once, with its style', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/');
  const footer = page.locator('site-footer');
  await expect(footer).toHaveCount(1);
  await expect(footer.getByText('HintWise builds tools like this')).toBeVisible();
  // Styled (centred) means the CSP let its shadow-root style through.
  const align = await footer.evaluate((el) => getComputedStyle(el.shadowRoot!.querySelector('aside')!).textAlign);
  expect(align).toBe('center');
});

test('no sideways scroll at 375 px, and the theme switch works', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await fakeApi(page);
  for (const path of ['/', `/c/${clip.code}`]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.goto('/');
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.locator('hw-theme-toggle').click();
  const after = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(after).not.toBe(before);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`no serious accessibility issue, ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await fakeApi(page);
    for (const path of ['/', `/c/${clip.code}`]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      if (path === '/') await page.getByText('My own Anthropic key', { exact: true }).click();
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const bad = results.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      expect(bad, `${scheme} ${path}`).toEqual([]);
    }
  });
}
