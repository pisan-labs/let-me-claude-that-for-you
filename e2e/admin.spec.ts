import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The admin page (/admin) against the production build (`vite preview`), so
// its CSP meta tag is enforced. The HintWise sign-in is faked: a session is
// put where the Supabase client keeps it, and every call to
// auth.hintwise.org is answered here. /api/admin/clips is faked too: the
// real checks are unit tested (test/admin-server.test.ts).

const AUTH = 'https://auth.hintwise.org';
const STORAGE_KEY = 'sb-auth-auth-token';
const USER = { id: '0b4e6a2c-1111-4222-8333-944455556666', email: 'owner@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' };

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const TOKEN = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: USER.id, email: USER.email, role: 'authenticated', aud: 'authenticated', exp })}.c2lnbmF0dXJl`;

const clips = [
  { code: 'Aaaaaaaa', question: 'How do I boil an egg?', answerStart: 'Put it in boiling water for 9 minutes.', answerCut: false, tone: 'snarky', source: 'hintwise', createdAt: '2026-12-10T09:00:00.000Z' },
  { code: 'Bbbbbbbb', question: '<img src=x onerror="document.title=1"> what is HTML?', answerStart: '<b>HTML</b> is the language of web pages', answerCut: true, tone: 'teach', source: 'byok', createdAt: '2026-12-11T09:00:00.000Z' },
  { code: 'Cccccccc', question: 'Is a tomato a fruit?', answerStart: 'Yes, botanically.', answerCut: false, tone: 'kind', source: 'hintwise', createdAt: '2026-12-10T12:00:00.000Z' },
];

async function signIn(page: Page) {
  await page.addInitScript(
    ([key, session]) => localStorage.setItem(key, session),
    [STORAGE_KEY, JSON.stringify({ access_token: TOKEN, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'refresh', user: USER })],
  );
}

async function fakePlatform(page: Page) {
  const calls: string[] = [];
  await page.route(`${AUTH}/**`, async (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    if (url.pathname === '/auth/v1/user') return route.fulfill({ json: USER });
    return route.fulfill({ status: 204, body: '' });
  });
  return calls;
}

async function fakeAdminApi(page: Page, status = 200) {
  const store = new Map(clips.map((c) => [c.code, c]));
  const seen: { method: string; url: string; auth: string | null }[] = [];
  await page.route('**/api/admin/clips**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    seen.push({ method: req.method(), url: url.pathname + url.search, auth: req.headers().authorization ?? null });
    if (req.headers().authorization !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, json: { error: 'signed-out', message: 'Sign in.' } });
    if (status !== 200) return route.fulfill({ status, json: { error: 'not-admin', message: 'This account is not a HintWise admin.' } });
    if (req.method() === 'DELETE') {
      store.delete(url.pathname.split('/').pop()!);
      return route.fulfill({ status: 204, body: '' });
    }
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const all = [...store.values()].filter((c) => c.question.toLowerCase().includes(q));
    // Two shares of the store, as the function pages through it.
    if (!url.searchParams.get('cursor')) return route.fulfill({ json: { clips: all.slice(0, 1), scanned: 1, cursor: 'A~' } });
    return route.fulfill({ json: { clips: all.slice(1), scanned: all.length - 1, cursor: null } });
  });
  return seen;
}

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

test('signed out: the sign-in buttons and a plain prompt, no links asked for', async ({ page }) => {
  await fakePlatform(page);
  const seen = await fakeAdminApi(page);
  await page.goto('/admin');
  await expect(page).toHaveTitle('Admin · Let Me Claude That');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email code' })).toBeVisible();
  await expect(page.getByText('This page is for HintWise admins.')).toBeVisible();
  await expect(page.locator('.admin-item')).toHaveCount(0);
  // The G draws (its style attributes are allowed by hash).
  const g = await page.locator('.hw-signin-google-logo svg').boundingBox();
  expect(g?.width).toBe(20);
  expect(seen).toEqual([]);
  await page.getByRole('button', { name: 'Email code' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('an admin sees every link newest first, searches, and deletes one after confirming in the page', async ({ page }) => {
  await signIn(page);
  await fakePlatform(page);
  const seen = await fakeAdminApi(page);
  await page.goto('/admin');
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  await expect(page.getByText('3 links.')).toBeVisible();
  await expect(page.locator('.admin-item')).toHaveCount(3);
  await expect(page.locator('.admin-question')).toHaveText([clips[1].question, clips[2].question, clips[0].question]);
  expect(seen.map((s) => s.url)).toEqual(['/api/admin/clips', '/api/admin/clips?cursor=A%7E']);
  expect(seen.every((s) => s.auth === `Bearer ${TOKEN}`)).toBe(true);

  // Stored text is text.
  await expect(page.locator('.admin-item img, .admin-item b')).toHaveCount(0);
  await expect(page).toHaveTitle('Admin · Let Me Claude That');
  await expect(page.locator('[data-code="Bbbbbbbb"] .admin-answer')).toHaveText('<b>HTML</b> is the language of web pages…');
  await expect(page.locator('[data-code="Bbbbbbbb"] .admin-meta')).toContainText('Teach · Own key ·');
  await expect(page.locator('[data-code="Bbbbbbbb"] a')).toHaveAttribute('href', '/c/Bbbbbbbb');

  await page.getByLabel('Search questions').fill('egg');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('1 link matches “egg”.')).toBeVisible();
  await expect(page.locator('.admin-item')).toHaveCount(1);

  await page.getByLabel('Search questions').fill('');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.locator('.admin-item')).toHaveCount(3);

  let dialogs = 0;
  page.on('dialog', () => dialogs++);
  await page.getByRole('button', { name: 'Delete link Cccccccc' }).click();
  const ask = page.getByRole('group', { name: 'Delete link Cccccccc?' });
  await expect(ask).toBeVisible();
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await ask.getByRole('button', { name: 'Delete link' }).click();
  await expect(page.getByText('Deleted the link /c/Cccccccc. 2 links.')).toBeVisible();
  await expect(page.locator('[data-code="Cccccccc"]')).toHaveCount(0);
  expect(seen.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/admin/clips/Cccccccc' });
  expect(dialogs).toBe(0);

  // Read again from the start: still gone.
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('2 links.')).toBeVisible();
  await expect(page.locator('[data-code="Cccccccc"]')).toHaveCount(0);
});

test('a signed-in account that is not an admin sees no links', async ({ page }) => {
  await signIn(page);
  await fakePlatform(page);
  await fakeAdminApi(page, 403);
  await page.goto('/admin');
  await expect(page.getByText('owner@example.com is not a HintWise admin, so no links are shown.')).toBeVisible();
  await expect(page.locator('.admin-item')).toHaveCount(0);
  await expect(page.getByRole('search')).toBeHidden();
});

test('the admin page: no sideways scroll at 375 px, footer once', async ({ page }) => {
  await signIn(page);
  await fakePlatform(page);
  await fakeAdminApi(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/admin');
  await expect(page.locator('.admin-item')).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator('site-footer[data-site-footer]')).toHaveCount(1);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the admin page: no serious accessibility issue, ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    await fakePlatform(page);
    await fakeAdminApi(page);
    await page.goto('/admin');
    await expect(page.locator('.admin-item')).toHaveCount(3);
    await page.getByRole('button', { name: 'Delete link Aaaaaaaa' }).click();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test(`signed out, ${scheme} theme: no serious accessibility issue`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await fakePlatform(page);
    await page.goto('/admin');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}
