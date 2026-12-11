// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/api';
import { makeAdminApi, type AdminApi, type ListInput } from '../src/lib/admin-api';
import { defaultFormatTime, mountAdmin, sourceLabel, type AdminPerson, type AdminViewDeps } from '../src/views/admin';
import type { AdminClip, AdminPage } from '../src/shared/admin';
import { flush } from './helpers';

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, name: string) => root.querySelector<T>(`[data-r="${name}"]`)!;

function c(code: string, minute: number, over: Partial<AdminClip> = {}): AdminClip {
  return {
    code,
    question: `Question ${code}?`,
    answerStart: `Answer ${code}`,
    answerCut: false,
    tone: 'snarky',
    source: 'hintwise',
    createdAt: new Date(Date.UTC(2026, 11, 10, 10, minute)).toISOString(),
    ...over,
  };
}

/** A session the test drives: sign in, sign out. */
function session() {
  let cb: ((p: AdminPerson | null) => void) | null = null;
  const unsubscribe = vi.fn();
  return {
    onSession: (f: (p: AdminPerson | null) => void) => {
      cb = f;
      return unsubscribe;
    },
    set: (p: AdminPerson | null) => cb?.(p),
    unsubscribe,
  };
}

async function settle() {
  for (let i = 0; i < 10; i++) await flush();
}

describe('admin page', () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement('main');
    document.body.replaceChildren(root);
  });

  function mount(api: Partial<AdminApi>, over: Partial<AdminViewDeps> = {}) {
    const s = session();
    const full: AdminApi = { list: vi.fn(async () => ({ clips: [], scanned: 0, cursor: null })), remove: vi.fn(async () => undefined), ...api };
    const view = mountAdmin(root, {
      api: full,
      onSession: s.onSession,
      token: async () => 'tok',
      origin: 'https://letmeclaudethat.hintwise.org',
      formatTime: (iso) => `at ${iso}`,
      ...over,
    });
    return { s, api: full, view };
  }

  it('without sign-in set up, says so and asks nothing', () => {
    const list = vi.fn();
    mountAdmin(root, { api: { list, remove: vi.fn() }, onSession: null, token: async () => null, origin: 'x' });
    expect($(root, 'gate').textContent).toMatch(/not set up/);
    expect($(root, 'panel').hidden).toBe(true);
    expect(list).not.toHaveBeenCalled();
  });

  it('signed out: a plain sign-in prompt and no request', async () => {
    const { s, api } = mount({});
    s.set(null);
    await settle();
    expect($(root, 'gate').textContent).toMatch(/Sign in/);
    expect($(root, 'panel').hidden).toBe(true);
    expect(api.list).not.toHaveBeenCalled();
  });

  it('not an admin (403): says so, shows no links', async () => {
    const { s } = mount({ list: vi.fn(async () => Promise.reject(new ApiError(403, 'not-admin', 'no'))) });
    s.set({ email: 'someone@example.com' });
    await settle();
    expect($(root, 'gate').textContent).toBe('someone@example.com is not a HintWise admin, so no links are shown. Sign in with an admin account.');
    expect($(root, 'panel').hidden).toBe(true);
    expect(root.querySelectorAll('.admin-item')).toHaveLength(0);
  });

  it('an expired session (401 or no token): asks to sign in again', async () => {
    const a = mount({ list: vi.fn(async () => Promise.reject(new ApiError(401, 'signed-out', 'no'))) });
    a.s.set({ email: 'a@example.com' });
    await settle();
    expect($(root, 'gate').textContent).toMatch(/expired/);
    const b = mount({}, { token: async () => null });
    b.s.set({ email: 'a@example.com' });
    await settle();
    expect($(root, 'gate').textContent).toMatch(/expired/);
    expect(b.api.list).not.toHaveBeenCalled();
  });

  it('reads every page with the cursor, then lists newest first with the details', async () => {
    const pages: AdminPage[] = [
      { clips: [c('Aaaaaaaa', 1), c('Bbbbbbbb', 5, { source: 'byok', tone: 'teach' })], scanned: 2, cursor: 'Bbbbbbbb' },
      { clips: [c('Cccccccc', 3), c('Aaaaaaaa', 1)], scanned: 2, cursor: null },
    ];
    const list = vi.fn(async (_input: ListInput, _token: string) => pages.shift()!);
    const { s } = mount({ list });
    s.set({ email: 'owner@example.com' });
    expect($(root, 'gate').textContent).toMatch(/Checking that owner@example.com/);
    await settle();
    expect(list.mock.calls.map((x) => x[0])).toEqual([
      { cursor: null, q: '' },
      { cursor: 'Bbbbbbbb', q: '' },
    ]);
    expect(list.mock.calls[0][1]).toBe('tok');
    expect($(root, 'panel').hidden).toBe(false);
    expect($(root, 'gate').hidden).toBe(true);
    const items = [...root.querySelectorAll<HTMLElement>('.admin-item')];
    expect(items.map((li) => li.dataset.code)).toEqual(['Bbbbbbbb', 'Cccccccc', 'Aaaaaaaa']);
    const first = items[0];
    expect(first.querySelector('.admin-question')!.textContent).toBe('Question Bbbbbbbb?');
    expect(first.querySelector('.admin-answer')!.textContent).toBe('Answer Bbbbbbbb');
    expect(first.querySelector('.admin-meta')!.textContent).toBe(`Teach · Own key · at ${c('Bbbbbbbb', 5).createdAt}`);
    expect(first.querySelector('time')!.getAttribute('datetime')).toBe(c('Bbbbbbbb', 5).createdAt);
    const a = first.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('/c/Bbbbbbbb');
    expect(a.textContent).toBe('https://letmeclaudethat.hintwise.org/c/Bbbbbbbb');
    expect(items[1].querySelector('.admin-meta')!.textContent).toMatch(/^Snarky · Free \(HintWise\)/);
    expect($(root, 'status').textContent).toBe('3 links.');
    expect($(root, 'resume').hidden).toBe(true);
  });

  it('renders questions and answers as text, never as HTML', async () => {
    const evil = '<img src=x onerror="window.pwned=1"><script>window.pwned=2</script>';
    const { s } = mount({ list: vi.fn(async () => ({ clips: [c('Aaaaaaaa', 1, { question: evil, answerStart: `<b>${evil}</b>`, answerCut: true })], scanned: 1, cursor: null })) });
    s.set({ email: 'owner@example.com' });
    await settle();
    const li = root.querySelector('.admin-item')!;
    expect(li.querySelector('.admin-question')!.textContent).toBe(evil);
    expect(li.querySelector('.admin-answer')!.textContent).toBe(`<b>${evil}</b>…`);
    expect(root.querySelector('img, script, b')).toBeNull();
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
  });

  it('searches with the API, from a fresh read', async () => {
    const list = vi.fn(async (input: { q?: string }) => ({ clips: input.q ? [c('Eggggggg', 2, { question: 'Boil an egg?' })] : [c('Aaaaaaaa', 1), c('Bbbbbbbb', 2)], scanned: 2, cursor: null }));
    const { s } = mount({ list });
    s.set({ email: 'owner@example.com' });
    await settle();
    $<HTMLInputElement>(root, 'q').value = '  egg ';
    $<HTMLFormElement>(root, 'search').dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(list).toHaveBeenLastCalledWith({ cursor: null, q: 'egg' }, 'tok');
    expect([...root.querySelectorAll<HTMLElement>('.admin-item')].map((li) => li.dataset.code)).toEqual(['Eggggggg']);
    expect($(root, 'status').textContent).toBe('1 link matches “egg”.');
  });

  it('shows a page at a time', async () => {
    const clips = Array.from({ length: 5 }, (_, i) => c(`Code000${i}`, i));
    const { s } = mount({ list: vi.fn(async () => ({ clips, scanned: 5, cursor: null })) }, { pageSize: 2 });
    s.set({ email: 'owner@example.com' });
    await settle();
    expect(root.querySelectorAll('.admin-item')).toHaveLength(2);
    expect($(root, 'status').textContent).toBe('5 links. Showing the newest 2.');
    $(root, 'more').click();
    $(root, 'more').click();
    expect(root.querySelectorAll('.admin-item')).toHaveLength(5);
    expect($(root, 'more').hidden).toBe(true);
  });

  it('stops after the most requests in one go and offers to read on', async () => {
    let n = 0;
    const list = vi.fn(async () => {
      n++;
      return { clips: [c(`Code${String(n).padStart(4, '0')}`, n)], scanned: 1, cursor: n < 3 ? `Code${String(n).padStart(4, '0')}` : null };
    });
    const { s } = mount({ list }, { maxPages: 2 });
    s.set({ email: 'owner@example.com' });
    await settle();
    expect(list).toHaveBeenCalledTimes(2);
    expect($(root, 'status').textContent).toBe('2 links in the first 2 links read.');
    expect($(root, 'resume').hidden).toBe(false);
    expect($(root, 'resume').textContent).toBe('Read on');
    $(root, 'resume').click();
    await settle();
    expect(list).toHaveBeenLastCalledWith({ cursor: 'Code0002', q: '' }, 'tok');
    expect(root.querySelectorAll('.admin-item')).toHaveLength(3);
    expect($(root, 'resume').hidden).toBe(true);
  });

  it('an outage shows the message and a Try again that goes on from the cursor', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ clips: [c('Aaaaaaaa', 1)], scanned: 1, cursor: 'Aaaaaaaa' })
      .mockRejectedValueOnce(new ApiError(503, 'unavailable', 'The admin check could not be made just now.'))
      .mockResolvedValueOnce({ clips: [c('Bbbbbbbb', 2)], scanned: 1, cursor: null });
    const { s } = mount({ list });
    s.set({ email: 'owner@example.com' });
    await settle();
    expect($(root, 'error').textContent).toBe('Could not read the links: The admin check could not be made just now.');
    expect($(root, 'resume').textContent).toBe('Try again');
    $(root, 'resume').click();
    await settle();
    expect(list).toHaveBeenLastCalledWith({ cursor: 'Aaaaaaaa', q: '' }, 'tok');
    expect($(root, 'error').textContent).toBe('');
    expect(root.querySelectorAll('.admin-item')).toHaveLength(2);
  });

  it('a non-Error failure still shows a message', async () => {
    const { s } = mount({ list: vi.fn(async () => Promise.reject('boom')) });
    s.set({ email: 'owner@example.com' });
    await settle();
    expect($(root, 'error').textContent).toBe('Could not read the links: boom');
  });

  describe('delete', () => {
    async function listed(remove: AdminApi['remove'] = vi.fn(async () => undefined)) {
      const m = mount({ list: vi.fn(async () => ({ clips: [c('Aaaaaaaa', 1), c('Bbbbbbbb', 2)], scanned: 2, cursor: null })), remove });
      m.s.set({ email: 'owner@example.com' });
      await settle();
      const li = root.querySelector<HTMLElement>('[data-code="Aaaaaaaa"]')!;
      return { ...m, li };
    }

    it('asks in the page first; Cancel puts it back', async () => {
      const confirmSpy = vi.spyOn(window, 'confirm');
      const { li, api } = await listed();
      const del = $<HTMLButtonElement>(li, 'delete');
      expect(del.textContent).toBe('Delete link Aaaaaaaa');
      del.click();
      expect($(li, 'ask').hidden).toBe(false);
      expect(del.hidden).toBe(true);
      expect(document.activeElement).toBe($(li, 'cancel'));
      $(li, 'cancel').click();
      expect($(li, 'ask').hidden).toBe(true);
      expect(document.activeElement).toBe(del);
      expect(api.remove).not.toHaveBeenCalled();
      expect(confirmSpy).not.toHaveBeenCalled();
    });

    it('deletes after the confirmation, and the link is gone from the list', async () => {
      const { li, api } = await listed();
      $(li, 'delete').click();
      $(li, 'confirm').click();
      await settle();
      expect(api.remove).toHaveBeenCalledWith('Aaaaaaaa', 'tok');
      expect(root.querySelector('[data-code="Aaaaaaaa"]')).toBeNull();
      expect(root.querySelectorAll('.admin-item')).toHaveLength(1);
      expect($(root, 'status').textContent).toBe('Deleted the link /c/Aaaaaaaa. 1 link.');
      expect(document.activeElement).toBe($(root, 'status'));
    });

    it('a failed delete says why and lets the admin try again', async () => {
      const remove = vi.fn().mockRejectedValueOnce(new ApiError(503, 'unavailable', 'Try later.')).mockResolvedValueOnce(undefined);
      const { li } = await listed(remove);
      $(li, 'delete').click();
      $(li, 'confirm').click();
      await settle();
      expect($(li, 'row-error').textContent).toBe('Could not delete it: Try later.');
      expect($<HTMLButtonElement>(li, 'confirm').disabled).toBe(false);
      expect(root.querySelector('[data-code="Aaaaaaaa"]')).not.toBeNull();
      $(li, 'confirm').click();
      await settle();
      expect(root.querySelector('[data-code="Aaaaaaaa"]')).toBeNull();
    });

    it('a refused delete (403) closes the panel', async () => {
      const { li } = await listed(vi.fn(async () => Promise.reject(new ApiError(403, 'not-admin', 'no'))));
      $(li, 'delete').click();
      $(li, 'confirm').click();
      await settle();
      expect($(root, 'panel').hidden).toBe(true);
      expect($(root, 'gate').textContent).toMatch(/not a HintWise admin/);
    });

    it('no token at delete time asks to sign in again', async () => {
      let token: string | null = 'tok';
      const m = mount({ list: vi.fn(async () => ({ clips: [c('Aaaaaaaa', 1)], scanned: 1, cursor: null })) }, { token: async () => token });
      m.s.set({ email: 'owner@example.com' });
      await settle();
      token = null;
      const li = root.querySelector<HTMLElement>('[data-code="Aaaaaaaa"]')!;
      $(li, 'delete').click();
      $(li, 'confirm').click();
      await settle();
      expect($(root, 'gate').textContent).toMatch(/expired/);
    });
  });

  it('signing out hides the links and stops a read in flight; destroy unsubscribes', async () => {
    let release: (p: AdminPage) => void = () => undefined;
    const list = vi.fn(() => new Promise<AdminPage>((r) => (release = r)));
    const { s, view } = mount({ list });
    s.set({ email: 'owner@example.com' });
    await settle();
    s.set(null);
    release({ clips: [c('Aaaaaaaa', 1)], scanned: 1, cursor: null });
    await settle();
    expect($(root, 'panel').hidden).toBe(true);
    expect(root.querySelectorAll('.admin-item')).toHaveLength(0);
    view.destroy();
    expect(s.unsubscribe).toHaveBeenCalled();
  });

  it('labels and times', () => {
    expect(sourceLabel('byok')).toBe('Own key');
    expect(sourceLabel('hintwise')).toBe('Free (HintWise)');
    expect(defaultFormatTime('nonsense')).toBe('nonsense');
    expect(defaultFormatTime('2026-12-10T10:00:00.000Z')).toMatch(/2026/);
  });
});

describe('admin API client', () => {
  const ok = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });

  it('lists with the token, the cursor and the search', async () => {
    const fetchFn = vi.fn(async () => ok({ clips: [], scanned: 0, cursor: null }));
    const api = makeAdminApi(fetchFn as unknown as typeof fetch);
    await api.list({ cursor: 'A~', q: 'egg & ham', limit: 10 }, 'tok');
    await api.list({}, 'tok');
    const calls = fetchFn.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('/api/admin/clips?cursor=A%7E&q=egg+%26+ham&limit=10');
    expect(calls[0][1].headers).toEqual({ authorization: 'Bearer tok' });
    expect(calls[1][0]).toBe('/api/admin/clips');
  });

  it('turns refusals into ApiError with the status, and checks the answer', async () => {
    const api = makeAdminApi((async () => ok({ error: 'not-admin', message: 'Not an admin.' }, 403)) as unknown as typeof fetch);
    await expect(api.list({}, 'tok')).rejects.toMatchObject({ status: 403, code: 'not-admin', message: 'Not an admin.' });
    const bad = makeAdminApi((async () => ok({ nope: true })) as unknown as typeof fetch);
    await expect(bad.list({}, 'tok')).rejects.toMatchObject({ status: 502, code: 'bad-answer' });
    const html = makeAdminApi((async () => new Response('<html>', { status: 500 })) as unknown as typeof fetch);
    await expect(html.list({}, 'tok')).rejects.toMatchObject({ status: 500, code: 'http' });
  });

  it('deletes with the token; a link already gone counts as deleted', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(ok(null, 204)).mockResolvedValueOnce(ok({ error: 'not-found' }, 404)).mockResolvedValueOnce(ok({ error: 'unavailable', message: 'Later.' }, 503));
    const api = makeAdminApi(fetchFn as unknown as typeof fetch);
    await api.remove('Ab3dE5gH', 'tok');
    expect(fetchFn).toHaveBeenCalledWith('/api/admin/clips/Ab3dE5gH', { method: 'DELETE', headers: { authorization: 'Bearer tok' } });
    await api.remove('Ab3dE5gH', 'tok');
    await expect(api.remove('Ab3dE5gH', 'tok')).rejects.toMatchObject({ status: 503, message: 'Later.' });
  });
});
