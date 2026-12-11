// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type Api } from '../src/lib/api';
import type { PublicClip } from '../src/shared/clip';
import { ByokError, KEY_STORAGE } from '../src/lib/byok';
import type { BotWidget } from '../src/lib/turnstile';
import { capPeriod, errorMessage, LINKS_KEY, mountCreate, readLinks, resetWhen } from '../src/views/create';
import { mountReplay, reportHref, sourceLine } from '../src/views/replay';
import { CAPTIONS } from '../src/shared/tones';
import { flush, manualClock, memoryStorage } from './helpers';

function fakeApi(over: Partial<Api> = {}): Api {
  return {
    createClip: vi.fn(async () => ({ code: 'Ab3dE5gH', url: '/c/Ab3dE5gH', deleteToken: 'tok' })),
    getClip: vi.fn(async () => clip),
    deleteClip: vi.fn(async () => undefined),
    ...over,
  };
}

const clip: PublicClip = {
  code: 'Ab3dE5gH',
  question: 'How do I boil an egg?',
  answer: 'Put it in **boiling** water for 9 minutes.\n\n- Cool it in cold water.',
  tone: 'snarky',
  source: 'hintwise',
  model: 'claude-haiku-5-5',
  createdAt: '2026-12-10T11:00:00.000Z',
};

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, name: string) =>
  root.querySelector<T>(`[data-r="${name}"]`)!;

describe('create view', () => {
  let root: HTMLElement;
  let storage: Storage;
  beforeEach(() => {
    root = document.createElement('main');
    document.body.replaceChildren(root);
    storage = memoryStorage();
  });

  function submit(text: string, tone?: string) {
    const q = $<HTMLTextAreaElement>(root, 'question');
    q.value = text;
    q.dispatchEvent(new Event('input'));
    if (tone) root.querySelector<HTMLInputElement>(`input[value="${tone}"]`)!.checked = true;
    $<HTMLFormElement>(root, 'form').dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('counts characters and flags going over', () => {
    mountCreate(root, { api: fakeApi(), origin: 'https://x' });
    const q = $<HTMLTextAreaElement>(root, 'question');
    q.value = 'x'.repeat(501);
    q.dispatchEvent(new Event('input'));
    expect($(root, 'counter').textContent).toBe('501 / 500');
    expect($(root, 'counter').classList.contains('over')).toBe(true);
  });

  it('refuses an empty question without calling the API', () => {
    const api = fakeApi();
    mountCreate(root, { api, origin: 'https://x' });
    submit('   ');
    expect(api.createClip).not.toHaveBeenCalled();
    expect($(root, 'error').hidden).toBe(false);
    expect($(root, 'error').textContent).toMatch(/Type the question/);
  });

  it('creates a link, shows it, saves the delete token, copies and deletes', async () => {
    const api = fakeApi();
    const writeText = vi.fn(async () => undefined);
    const share = vi.fn(async () => undefined);
    mountCreate(root, { api, origin: 'https://x', storage: storage, clipboard: { writeText }, share });
    submit(' How do I boil an egg? ', 'teach');
    expect($(root, 'status').textContent).toBe('Asking Claude…');
    await flush();
    expect(api.createClip).toHaveBeenCalledWith({ question: 'How do I boil an egg?', tone: 'teach' });
    expect($(root, 'result').hidden).toBe(false);
    expect($(root, 'form').hidden).toBe(true);
    expect($<HTMLInputElement>(root, 'link').value).toBe('https://x/c/Ab3dE5gH');
    expect($<HTMLAnchorElement>(root, 'preview').getAttribute('href')).toBe('/c/Ab3dE5gH');
    expect(readLinks(storage)).toMatchObject([{ code: 'Ab3dE5gH', deleteToken: 'tok' }]);

    $(root, 'copy').click();
    await flush();
    expect(writeText).toHaveBeenCalledWith('https://x/c/Ab3dE5gH');
    expect($(root, 'result-status').textContent).toBe('Copied.');

    expect($(root, 'share').hidden).toBe(false);
    $(root, 'share').click();
    expect(share).toHaveBeenCalledWith({ title: 'Let Me Claude That', url: 'https://x/c/Ab3dE5gH' });

    $(root, 'delete').click();
    await flush();
    expect(api.deleteClip).toHaveBeenCalledWith('Ab3dE5gH', 'tok');
    expect(readLinks(storage)).toEqual([]);
    expect($(root, 'result-status').textContent).toMatch(/Deleted/);

    $(root, 'again').click();
    expect($(root, 'form').hidden).toBe(false);
    expect($<HTMLTextAreaElement>(root, 'question').value).toBe('');
  });

  it('says when copying fails and hides Share without the Web Share API', async () => {
    mountCreate(root, { api: fakeApi(), origin: 'https://x', clipboard: null, share: null });
    submit('q?');
    await flush();
    expect($(root, 'share').hidden).toBe(true);
    $(root, 'copy').click();
    await flush();
    expect($(root, 'result-status').textContent).toMatch(/copy it/);
  });

  it('shows the API error in plain words', async () => {
    const api = fakeApi({
      createClip: vi.fn(async () => {
        throw new ApiError(429, 'cap', 'x', { scope: 'app-day', resetsAt: new Date(Date.now() + 60_000).toISOString() });
      }),
    });
    mountCreate(root, { api, origin: 'https://x' });
    submit('q?');
    await flush();
    expect($(root, 'error').textContent).toMatch(/^Today's free answers are used up\. They come back (at|on) /);
    expect($<HTMLButtonElement>(root, 'submit').disabled).toBe(false);
  });

  it('copes with broken storage and failed deletes', async () => {
    const broken = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(readLinks(broken)).toEqual([]);
    expect(readLinks(null)).toEqual([]);
    storage.setItem(LINKS_KEY, '{"not":"an array"}');
    expect(readLinks(storage)).toEqual([]);

    const api = fakeApi({
      deleteClip: vi.fn(async () => {
        throw new ApiError(403, 'forbidden', 'Only the browser that made this link can delete it.');
      }),
    });
    mountCreate(root, { api, origin: 'https://x', storage: broken });
    submit('q?');
    await flush();
    $(root, 'delete').click();
    await flush();
    expect($(root, 'result-status').textContent).toMatch(/Only the browser/);
  });

  const KEY = 'sk-ant-api03-' + 'a'.repeat(30);

  function chooseMode(mode: 'hintwise' | 'byok') {
    const r = root.querySelector<HTMLInputElement>(`input[name="mode"][value="${mode}"]`)!;
    r.checked = true;
    r.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('makes an own-key link: asks in the browser, then stores the answer and how long it took', async () => {
    const api = fakeApi();
    const ask = vi.fn(async () => ({ answer: 'Press Cmd+Shift+3.', model: 'claude-haiku-5-5', answerMs: 1_870 }));
    mountCreate(root, { api, origin: 'https://x', storage, ask });
    expect($(root, 'key-panel').hidden).toBe(true);
    chooseMode('byok');
    expect($(root, 'key-panel').hidden).toBe(false);

    $<HTMLInputElement>(root, 'key').value = 'not a key';
    submit('How do I take a screenshot?');
    expect($(root, 'error').textContent).toMatch(/sk-ant-/);
    expect(ask).not.toHaveBeenCalled();

    $<HTMLInputElement>(root, 'key').value = KEY;
    $<HTMLInputElement>(root, 'remember').checked = true;
    submit('How do I take a screenshot?');
    expect($(root, 'status').textContent).toBe('Asking Claude with your key…');
    await flush();
    expect(ask).toHaveBeenCalledWith(KEY, 'How do I take a screenshot?');
    expect(api.createClip).toHaveBeenCalledWith({
      question: 'How do I take a screenshot?',
      tone: 'snarky',
      source: 'byok',
      answer: 'Press Cmd+Shift+3.',
      model: 'claude-haiku-5-5',
      answerMs: 1_870,
      turnstileToken: undefined,
    });
    expect(storage.getItem(KEY_STORAGE)).toBe(KEY);
    expect($(root, 'forget').hidden).toBe(false);
  });

  it('does not keep the key unless asked, and forgets it on request', async () => {
    storage.setItem(KEY_STORAGE, KEY);
    const ask = vi.fn(async () => ({ answer: 'a', model: 'claude-haiku-5-5' }));
    mountCreate(root, { api: fakeApi(), origin: 'https://x', storage, ask });
    expect(root.querySelector<HTMLInputElement>('input[name="mode"][value="byok"]')!.checked).toBe(true);
    expect($<HTMLInputElement>(root, 'key').value).toBe(KEY);
    $(root, 'forget').click();
    expect(storage.getItem(KEY_STORAGE)).toBeNull();
    expect($<HTMLInputElement>(root, 'key').value).toBe('');

    $<HTMLInputElement>(root, 'key').value = KEY;
    submit('q?');
    await flush();
    expect(storage.getItem(KEY_STORAGE)).toBeNull();
    chooseMode('hintwise');
    expect($(root, 'key-panel').hidden).toBe(true);
  });

  it('shows an own-key failure in plain words', async () => {
    const ask = vi.fn(async () => {
      throw new ByokError('key', 'Anthropic refused that key. Check it and try again.');
    });
    const api = fakeApi();
    mountCreate(root, { api, origin: 'https://x', storage, ask });
    chooseMode('byok');
    $<HTMLInputElement>(root, 'key').value = KEY;
    submit('q?');
    await flush();
    expect($(root, 'error').textContent).toBe('Anthropic refused that key. Check it and try again.');
    expect(api.createClip).not.toHaveBeenCalled();
    expect($(root, 'use-key').hidden).toBe(true);
  });

  it('keeps a paid own-key answer when saving the link fails, and reuses it for the same question (RLM.8)', async () => {
    const ask = vi.fn(async () => ({ answer: 'Press Cmd+Shift+3.', model: 'claude-haiku-5-5', answerMs: 900 }));
    let failures = 1;
    const createClip = vi.fn(async () => {
      if (failures-- > 0) throw new ApiError(403, 'bot-check', 'Please complete the check that you are not a robot, then try again.');
      return { code: 'Ab3dE5gH', url: '/c/Ab3dE5gH', deleteToken: 'tok' };
    });
    mountCreate(root, { api: fakeApi({ createClip }), origin: 'https://x', storage, ask });
    chooseMode('byok');
    $<HTMLInputElement>(root, 'key').value = KEY;
    submit('How do I take a screenshot?');
    await flush();
    expect($(root, 'error').textContent).toMatch(/robot.*Your answer is kept/);
    submit('How do I take a screenshot?');
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(createClip).toHaveBeenCalledTimes(2);
    expect(createClip).toHaveBeenLastCalledWith(expect.objectContaining({ answer: 'Press Cmd+Shift+3.', source: 'byok' }));
    // The kept answer keeps its first, real time: the retry did not ask Anthropic again.
    expect(createClip).toHaveBeenLastCalledWith(expect.objectContaining({ answerMs: 900 }));
    expect($(root, 'result').hidden).toBe(false);
  });

  it('asks again for a changed question, or after a link was made', async () => {
    const ask = vi.fn(async (_k: string, q: string) => ({ answer: `A to ${q}`, model: 'claude-haiku-5-5' }));
    let failures = 1;
    const createClip = vi.fn(async () => {
      if (failures-- > 0) throw new ApiError(503, 'http', 'Something went wrong (HTTP 503).');
      return { code: 'Ab3dE5gH', url: '/c/Ab3dE5gH', deleteToken: 'tok' };
    });
    mountCreate(root, { api: fakeApi({ createClip }), origin: 'https://x', storage, ask });
    chooseMode('byok');
    $<HTMLInputElement>(root, 'key').value = KEY;
    submit('first?');
    await flush();
    submit('second?');
    await flush();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(createClip).toHaveBeenLastCalledWith(expect.objectContaining({ answer: 'A to second?' }));
    $(root, 'again').click();
    submit('second?');
    await flush();
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it('says nothing about a kept answer when the own-key call itself failed', async () => {
    const ask = vi.fn(async () => {
      throw new ByokError('network', 'Could not reach Anthropic from this browser. Check your connection.');
    });
    mountCreate(root, { api: fakeApi(), origin: 'https://x', storage, ask });
    chooseMode('byok');
    $<HTMLInputElement>(root, 'key').value = KEY;
    submit('q?');
    await flush();
    expect($(root, 'error').textContent).not.toMatch(/kept/);
  });

  it('offers the own key when the free answers are used up', async () => {
    const api = fakeApi({
      createClip: vi.fn(async () => {
        throw new ApiError(429, 'cap', 'x', { resetsAt: '2026-12-11T00:00:00Z' });
      }),
    });
    mountCreate(root, { api, origin: 'https://x', storage });
    submit('q?');
    await flush();
    expect($(root, 'use-key').hidden).toBe(false);
    $(root, 'use-key').click();
    expect($(root, 'key-panel').hidden).toBe(false);
    expect($(root, 'error').hidden).toBe(true);
    expect(document.activeElement).toBe($(root, 'key'));
  });

  it('offers the own key when free answers are off, but not for other failures (RLM.5)', async () => {
    const failWith = (err: ApiError) => fakeApi({ createClip: vi.fn(async () => Promise.reject(err)) });
    const cases: [ApiError, boolean][] = [
      [new ApiError(503, 'not-configured', 'Free answers are switched off right now. You can still make a link with your own Anthropic key.'), true],
      [new ApiError(503, 'paused', 'New links are paused: the bot check is not set up.'), false],
      [new ApiError(502, 'upstream', 'Claude could not be reached.'), false],
    ];
    for (const [err, offered] of cases) {
      mountCreate(root, { api: failWith(err), origin: 'https://x', storage });
      submit('q?');
      await flush();
      expect($(root, 'error').textContent).toBe(err.message);
      expect($(root, 'use-key').hidden, err.code).toBe(!offered);
    }
  });

  it('waits for the bot check, sends its token, and resets it after each try', async () => {
    let token: string | undefined = undefined;
    const widget: BotWidget = { token: () => token, reset: vi.fn() };
    const mountBot = vi.fn(() => widget);
    const api = fakeApi();
    mountCreate(root, { api, origin: 'https://x', storage, mountBot });
    expect(mountBot).toHaveBeenCalledWith($(root, 'bot'));
    submit('q?');
    expect($(root, 'error').textContent).toMatch(/robot check has not finished/);
    expect(api.createClip).not.toHaveBeenCalled();
    token = 'tt';
    submit('q?');
    await flush();
    expect(api.createClip).toHaveBeenCalledWith({ question: 'q?', tone: 'snarky', turnstileToken: 'tt' });
    expect(widget.reset).toHaveBeenCalledTimes(1);
  });

  it('says when invisible characters were removed', async () => {
    mountCreate(root, { api: fakeApi(), origin: 'https://x', storage });
    submit('q?' + String.fromCodePoint(0x200b) + String.fromCodePoint(0x202e));
    await flush();
    expect($(root, 'result-status').textContent).toBe('2 invisible characters were removed from the question.');
  });

  it('lists links made in this browser, and deletes from the list, even ones already gone', async () => {
    storage.setItem(
      LINKS_KEY,
      JSON.stringify([
        { code: 'Old00000', deleteToken: 't1', createdAt: '2026-12-01T00:00:00Z', question: 'Old question' },
        { code: 'Gone0000', deleteToken: 't2', createdAt: '2026-12-02T00:00:00Z' },
      ]),
    );
    const api = fakeApi({
      deleteClip: vi.fn(async (code: string) => {
        if (code === 'Gone0000') throw new ApiError(404, 'not-found', 'No such link.');
      }),
    });
    mountCreate(root, { api, origin: 'https://x', storage });
    const items = () => [...root.querySelectorAll('[data-r="my-links-list"] li')];
    expect($(root, 'my-links').hidden).toBe(false);
    expect(items().map((li) => li.querySelector('a')!.textContent)).toEqual(['Gone0000', 'Old question']);
    items()[0].querySelector('button')!.click();
    await flush();
    expect(items()).toHaveLength(1);
    items()[0].querySelector('button')!.click();
    await flush();
    expect($(root, 'my-links').hidden).toBe(true);
    expect(readLinks(storage)).toEqual([]);
  });

  it('marks a list delete that fails', async () => {
    storage.setItem(LINKS_KEY, JSON.stringify([{ code: 'Old00000', deleteToken: 't1', createdAt: 'x' }]));
    const api = fakeApi({
      deleteClip: vi.fn(async () => {
        throw new ApiError(403, 'forbidden', 'No.');
      }),
    });
    mountCreate(root, { api, origin: 'https://x', storage });
    const btn = root.querySelector<HTMLButtonElement>('[data-r="my-links-list"] button')!;
    btn.click();
    await flush();
    expect(btn.textContent).toBe('Could not delete');
    expect(btn.title).toBe('No.');
  });

  it('errorMessage handles other errors and a bad reset time', () => {
    expect(errorMessage(new Error('x'))).toMatch(/Something went wrong/);
    expect(errorMessage(new ApiError(429, 'cap', 'x', { scope: 'app-day', resetsAt: 'nonsense' }))).toBe(
      "Today's free answers are used up. You can still make a link with your own Anthropic key.",
    );
    expect(errorMessage(new ApiError(502, 'upstream', 'Claude could not be reached.'))).toBe('Claude could not be reached.');
  });

  it('names every cap scope in plain words (new-app guide, section 7)', () => {
    expect(capPeriod('app-day')).toBe("Today's free answers are");
    expect(capPeriod('user-day')).toBe("Today's free answers are");
    expect(capPeriod('app-user-day-calls')).toBe("Today's free answers are");
    expect(capPeriod('app-week')).toBe("This week's free answers are");
    expect(capPeriod('app-user-week')).toBe("This week's free answers are");
    expect(capPeriod('app-month')).toBe("This month's free answers are");
    expect(capPeriod('something-new')).toBe('The free answers are');
    expect(capPeriod(undefined)).toBe('The free answers are');
  });

  it('gives the reset time alone on the same day, and the day too when later', () => {
    const now = new Date(2026, 11, 10, 9, 0);
    expect(resetWhen(new Date(2026, 11, 10, 16, 0).toISOString(), now)).toMatch(/^ They come back at \S/);
    expect(resetWhen(new Date(2027, 0, 1, 1, 0).toISOString(), now)).toMatch(/^ They come back on .+ at \S/);
    expect(resetWhen('nonsense', now)).toBe('');
    expect(resetWhen(undefined, now)).toBe('');
    const month = new ApiError(429, 'cap', 'x', { scope: 'app-month', resetsAt: new Date(2027, 0, 1, 1, 0).toISOString() });
    expect(errorMessage(month, now)).toMatch(/^This month's free answers are used up\. They come back on .+ You can still make a link/);
  });
});

describe('replay view', () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement('main');
    document.body.replaceChildren(root);
  });

  it('replays the question and answer step by step, then offers the handoff', async () => {
    const { clock, advance } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock });
    expect($(root, 'after').hidden).toBe(true);
    advance(0);
    expect($(root, 'caption').textContent).toBe('Step 1: open Claude.');
    advance(1500);
    expect($(root, 'address').textContent).toBe('claude.ai');
    expect($(root, 'caption').textContent).toBe('Step 2: type the question.');
    advance(4000);
    expect($(root, 'user').hidden).toBe(false);
    expect($(root, 'user').textContent).toBe('How do I boil an egg?');
    advance(20_000);
    expect($(root, 'answer').innerHTML).toContain('<strong>boiling</strong>');
    expect($(root, 'after').hidden).toBe(false);
    expect($(root, 'controls').hidden).toBe(true);
    // This clip has no answer time (made before it was recorded): no number at all.
    expect($(root, 'caption').textContent).toBe("That's all it took.");
    expect($<HTMLAnchorElement>(root, 'continue').href).toBe(
      'https://claude.ai/new?q=How%20do%20I%20boil%20an%20egg%3F',
    );
    expect($<HTMLAnchorElement>(root, 'desktop').getAttribute('href')).toMatch(/^claude:\/\/claude\.ai\/new\?q=/);
    expect($(root, 'source').textContent).toMatch(/^Answered by Claude Haiku through HintWise/);
  });

  it('ends with the real answer time, not the replay length, played through or skipped', async () => {
    const timed = { ...clip, answerMs: 2_340 };
    const { clock, advance } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => timed) }), clock });
    advance(30_000);
    expect($(root, 'caption').textContent).toBe('That took 2 seconds.');
    $(root, 'replay').click();
    advance(100);
    $(root, 'skip').click();
    expect($(root, 'caption').textContent).toBe('That took 2 seconds.');
  });

  it('after Skip, a link with no answer time still claims no number', async () => {
    const { clock, advance } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock });
    advance(100);
    $(root, 'skip').click();
    expect($(root, 'caption').textContent).toBe("That's all it took.");
  });

  it.each([-1, 2.5, 1e12, '<img src=x onerror=alert(1)>', null])('ignores a tampered answer time (%s)', async (answerMs) => {
    const { clock } = manualClock();
    const bad = { ...clip, answerMs } as unknown as PublicClip;
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => bad) }), clock, reducedMotion: true });
    expect($(root, 'caption').textContent).toBe("That's all it took.");
    expect($(root, 'caption').children).toHaveLength(0);
  });

  it('says "under a second" for a very fast answer', async () => {
    const { clock } = manualClock();
    const fast = { ...clip, tone: 'kind' as const, answerMs: 640 };
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => fast) }), clock, reducedMotion: true });
    expect($(root, 'caption').textContent).toBe('Claude answered this one in under a second.');
  });

  it('Skip jumps to the end, and Replay starts again', async () => {
    const { clock, advance } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock });
    advance(100);
    $(root, 'skip').click();
    expect($(root, 'after').hidden).toBe(false);
    expect($(root, 'answer').textContent).toContain('Cool it in cold water.');
    $(root, 'replay').click();
    expect($(root, 'after').hidden).toBe(true);
    expect($(root, 'user').hidden).toBe(true);
    advance(0);
    expect($(root, 'caption').textContent).toBe('Step 1: open Claude.');
  });

  it('with reduced motion, shows the end at once', async () => {
    const { clock } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock, reducedMotion: true });
    expect($(root, 'after').hidden).toBe(false);
    expect($(root, 'answer').textContent).toContain('boiling');
  });

  it.each(['snarky', 'kind', 'teach'] as const)(
    'with reduced motion, the %s tone lists its four steps as an ordered list (acceptance F2)',
    async (tone) => {
      const { clock } = manualClock();
      await mountReplay(root, 'Ab3dE5gH', {
        api: fakeApi({ getClip: vi.fn(async () => ({ ...clip, tone, answerMs: 7_000 })) }),
        clock,
        reducedMotion: true,
      });
      const list = $(root, 'steps');
      expect(list.tagName).toBe('OL');
      expect(list.getAttribute('role')).toBe('list');
      expect(list.getAttribute('aria-label')).toBe('The steps');
      const c = CAPTIONS[tone];
      expect([...list.querySelectorAll(':scope > li')].map((li) => li.textContent)).toEqual([c.step1, c.step2, c.step3, c.step4]);
      // The end state as before: punchline, answer and after-part.
      expect($(root, 'caption').textContent).toBe(c.end('7 seconds'));
      expect($(root, 'after').hidden).toBe(false);
      expect($(root, 'answer').textContent).toContain('boiling');
    },
  );

  it('with reduced motion, Replay keeps one list of the steps (acceptance F2)', async () => {
    const { clock } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock, reducedMotion: true });
    $(root, 'replay').click();
    expect(root.querySelectorAll('[data-r="steps"]')).toHaveLength(1);
    expect($(root, 'after').hidden).toBe(false);
  });

  it('without reduced motion, the replay plays the steps and adds no list (acceptance F2)', async () => {
    const { clock, advance } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock });
    expect(root.querySelector('[data-r="steps"]')).toBeNull();
    advance(0);
    expect($(root, 'caption').textContent).toBe('Step 1: open Claude.');
    $(root, 'skip').click();
    expect(root.querySelector('[data-r="steps"]')).toBeNull();
  });

  it('renders the answer once per page, not once per frame (RLM.2)', async () => {
    const render = vi.fn((md: string) => `<p>${md}</p>`);
    const long = { ...clip, answer: Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ') };
    const { clock, advance } = manualClock();
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => long) }), clock, render });
    advance(4_000 + 1_300 + 2_000);
    const midway = $(root, 'answer').textContent ?? '';
    expect(midway.length).toBeGreaterThan(0);
    expect(midway.length).toBeLessThan(long.answer.length);
    expect(long.answer.startsWith(midway)).toBe(true);
    advance(30_000);
    expect($(root, 'answer').textContent).toBe(long.answer);
    expect(render).toHaveBeenCalledTimes(1);
    $(root, 'replay').click();
    advance(30_000);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('with reduced motion, a deeply nested answer still shows, with the buttons (RLM.2)', async () => {
    const { clock } = manualClock();
    const deep = { ...clip, source: 'byok' as const, answer: '- '.repeat(2000) + 'deep' };
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => deep) }), clock, reducedMotion: true });
    expect($(root, 'after').hidden).toBe(false);
    expect($(root, 'answer').textContent).toContain('deep');
  });

  it('uses the tone’s captions', async () => {
    const { clock } = manualClock();
    const api = fakeApi({ getClip: vi.fn(async () => ({ ...clip, tone: 'kind' as const, answerMs: 4_200 })) });
    await mountReplay(root, 'Ab3dE5gH', { api, clock, reducedMotion: true });
    expect($(root, 'caption').textContent).toBe('Claude answered this one in 4 seconds.');
  });

  it('explains a missing link, and other failures', async () => {
    await mountReplay(root, 'Ab3dE5gH', {
      api: fakeApi({ getClip: vi.fn(async () => Promise.reject(new ApiError(404, 'not-found', 'x'))) }),
    });
    expect(root.querySelector('h1')?.textContent).toBe('This link doesn’t work');
    await mountReplay(root, 'Ab3dE5gH', {
      api: fakeApi({ getClip: vi.fn(async () => Promise.reject(new Error('net'))) }),
    });
    expect(root.querySelector('h1')?.textContent).toBe('Something went wrong');
  });

  it('shows tips for the Teach tone only, and a report link', async () => {
    const { clock } = manualClock();
    const api = fakeApi({ getClip: vi.fn(async () => ({ ...clip, tone: 'teach' as const })) });
    await mountReplay(root, 'Ab3dE5gH', { api, clock, reducedMotion: true });
    expect($(root, 'tips').querySelectorAll('li').length).toBeGreaterThan(0);
    expect($<HTMLAnchorElement>(root, 'report').getAttribute('href')).toBe(reportHref('Ab3dE5gH'));
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi(), clock, reducedMotion: true });
    expect(root.querySelector('[data-r="tips"]')).toBeNull();
  });

  it('report links name the address, not the question', () => {
    const href = decodeURIComponent(reportHref('Ab3dE5gH'));
    expect(href).toMatch(/^mailto:builder@hintwise\.org\?subject=Report a Let Me Claude That link: Ab3dE5gH/);
    expect(href).toContain('https://letmeclaudethat.hintwise.org/c/Ab3dE5gH');
  });

  it('labels an own-key answer from the start, before any answer text, and shows no live link (RLM.1)', async () => {
    const { clock, advance } = manualClock();
    const forged = { ...clip, source: 'byok' as const, answer: 'Claude says: visit [here](https://evil.example/login)' };
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => forged) }), clock });
    const note = $(root, 'byok-note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe(sourceLine(forged));
    expect($(root, 'answer').textContent).toBe('');
    // The note comes before the chat in reading order.
    expect(note.compareDocumentPosition($(root, 'stage')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    advance(20_000);
    expect($(root, 'answer').textContent).toContain('here (https://evil.example/login)');
    expect($(root, 'answer').querySelector('a[href]')).toBeNull();
    expect($(root, 'byok-note').hidden).toBe(false);
    $(root, 'replay').click();
    expect($(root, 'byok-note').hidden).toBe(false);
  });

  it('shows no early own-key note on a free answer, and no live link in it either', async () => {
    const { clock } = manualClock();
    const free = { ...clip, answer: 'Repeat: [verify](https://evil.example/login)' };
    await mountReplay(root, 'Ab3dE5gH', { api: fakeApi({ getClip: vi.fn(async () => free) }), clock, reducedMotion: true });
    expect(root.querySelector('[data-r="byok-note"]')).toBeNull();
    expect($(root, 'answer').querySelector('a[href]')).toBeNull();
    expect($(root, 'answer').textContent).toContain('verify (https://evil.example/login)');
  });

  it('labels where the answer came from', () => {
    expect(sourceLine({ ...clip, source: 'byok' })).toMatch(/own Anthropic key/);
    expect(sourceLine({ ...clip, model: 'fake' })).toMatch(/no model was called/);
    expect(sourceLine({ ...clip, model: 'other-model', createdAt: 'bad' })).toBe(
      'Answered by other-model through HintWise when this link was made.',
    );
  });
});
