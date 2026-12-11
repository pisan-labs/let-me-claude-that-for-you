/** The creator's page: the question, the tone, where the answer comes from, then the link. */
import { ApiError, type Api, type Created } from '../lib/api';
import { askWithKey, ByokError, KEY_STORAGE, looksLikeKey, type OwnKeyAnswer } from '../lib/byok';
import { el, part } from '../lib/dom';
import { clipPath } from '../lib/links';
import { track } from '../lib/track';
import type { BotWidget } from '../lib/turnstile';
import { TONES, type Tone } from '../shared/clip';
import { charCount, checkQuestion, MAX_QUESTION_CHARS } from '../shared/text';
import { CAPTIONS } from '../shared/tones';

export const LINKS_KEY = 'lmct.links';
const MAX_SAVED_LINKS = 20;
const LINKS_SHOWN = 10;

export interface SavedLink {
  code: string;
  deleteToken: string;
  createdAt: string;
  question?: string;
}

type Mode = 'hintwise' | 'byok';

export interface CreateDeps {
  api: Api;
  origin: string;
  storage?: Storage | null;
  clipboard?: Pick<Clipboard, 'writeText'> | null;
  share?: ((data: ShareData) => Promise<void>) | null;
  now?: () => Date;
  /** Mounts the bot check in the given element; null when the site has none (local work). */
  mountBot?: ((el: HTMLElement) => BotWidget) | null;
  ask?: (apiKey: string, question: string) => Promise<OwnKeyAnswer>;
}

function readJson<T>(storage: Storage | null | undefined, key: string, fallback: T): T {
  try {
    const raw = storage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(storage: Storage | null | undefined, key: string, value: string | null): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    // Blocked storage: the page still works, it just can't remember.
  }
}

export function readLinks(storage: Storage | null | undefined): SavedLink[] {
  const parsed = readJson<unknown>(storage, LINKS_KEY, []);
  return Array.isArray(parsed) ? (parsed as SavedLink[]) : [];
}

function writeLinks(storage: Storage | null | undefined, links: SavedLink[]): void {
  write(storage, LINKS_KEY, JSON.stringify(links.slice(-MAX_SAVED_LINKS)));
}

function savedKey(storage: Storage | null | undefined): string {
  try {
    return storage?.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

/**
 * The gateway's cap scope in plain words (claude-built-apps
 * docs/new-app-guide.md, section 7, "What the app shows on a 429"). Every
 * visitor shares one stand-in user, so each scope is the site's shared
 * allowance; what differs is when it comes back.
 */
export function capPeriod(scope: unknown): string {
  if (typeof scope !== 'string') return 'The free answers are';
  if (scope.includes('month')) return "This month's free answers are";
  if (scope.includes('week')) return "This week's free answers are";
  if (scope.includes('day')) return "Today's free answers are";
  return 'The free answers are';
}

/** When the free answers come back, in the visitor's local time. */
export function resetWhen(resetsAt: unknown, now: Date): string {
  const at = new Date(typeof resetsAt === 'string' ? resetsAt : '');
  if (Number.isNaN(at.getTime())) return '';
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (at.toDateString() === now.toDateString()) return ` They come back at ${time}.`;
  const day = at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return ` They come back on ${day} at ${time}.`;
}

export function errorMessage(err: unknown, now: Date = new Date()): string {
  if (err instanceof ApiError) {
    if (err.code === 'cap') {
      const when = resetWhen(err.extra.resetsAt, now);
      return `${capPeriod(err.extra.scope)} used up.${when} You can still make a link with your own Anthropic key.`;
    }
    return err.message;
  }
  if (err instanceof ByokError) return err.message;
  return 'Something went wrong. Please try again.';
}

function radio(name: string, value: string, label: string, hint: string, checked: boolean): HTMLLabelElement {
  return el(
    'label',
    { class: 'choice' },
    el('input', { type: 'radio', name, value, checked }),
    el('span', { class: 'choice-name' }, label),
    el('span', { class: 'choice-hint' }, hint),
  );
}

export function mountCreate(root: HTMLElement, deps: CreateDeps): void {
  const now = deps.now ?? (() => new Date());
  const ask = deps.ask ?? askWithKey;
  const saved = savedKey(deps.storage);
  const remembered = looksLikeKey(saved) ? saved : '';

  const view = el(
    'section',
    { class: 'create' },
    el('h1', {}, 'Let Me Claude That'),
    el(
      'p',
      { class: 'lede' },
      'Someone asked you something Claude could answer? Make a link that shows them how, with Claude’s real answer.',
    ),
    el(
      'form',
      { 'data-r': 'form', novalidate: true },
      el('label', { for: 'question', class: 'field-label' }, 'What did they ask you?'),
      el('textarea', {
        id: 'question',
        name: 'question',
        rows: '3',
        'data-r': 'question',
        'aria-describedby': 'counter',
        placeholder: 'How do I take a screenshot on a Mac?',
      }),
      el('p', { id: 'counter', class: 'counter', 'data-r': 'counter' }, `0 / ${MAX_QUESTION_CHARS}`),
      el(
        'fieldset',
        { class: 'choices' },
        el('legend', {}, 'Tone'),
        ...TONES.map((t, i) => radio('tone', t, CAPTIONS[t].label, CAPTIONS[t].hint, i === 0)),
      ),
      el(
        'fieldset',
        { class: 'choices two' },
        el('legend', {}, 'Answer with'),
        radio('mode', 'hintwise', 'HintWise’s free answers', 'Free, a limited number each day.', !remembered),
        radio('mode', 'byok', 'My own Anthropic key', 'Your key stays in this browser.', !!remembered),
      ),
      el(
        'div',
        { class: 'key-panel', 'data-r': 'key-panel', hidden: !remembered },
        el('label', { for: 'api-key', class: 'field-label' }, 'Anthropic API key'),
        el('input', {
          id: 'api-key',
          type: 'password',
          autocomplete: 'off',
          spellcheck: 'false',
          'data-r': 'key',
          placeholder: 'sk-ant-…',
          'aria-describedby': 'key-note',
        }),
        el(
          'p',
          { id: 'key-note', class: 'note' },
          'Your browser sends the key straight to api.anthropic.com. HintWise never sees it, and Anthropic bills your account.',
        ),
        el(
          'label',
          { class: 'check' },
          el('input', { type: 'checkbox', 'data-r': 'remember', checked: !!remembered }),
          ' Remember my key in this browser',
        ),
        el('button', { type: 'button', class: 'link-button', 'data-r': 'forget', hidden: !remembered }, 'Forget my key'),
      ),
      el('div', { class: 'bot', 'data-r': 'bot' }),
      el('button', { type: 'submit', class: 'primary', 'data-r': 'submit' }, 'Create link'),
      el('p', { class: 'status', role: 'status', 'data-r': 'status' }),
      el('p', { class: 'error', role: 'alert', 'data-r': 'error', hidden: true }),
      el('button', { type: 'button', 'data-r': 'use-key', hidden: true }, 'Use my own key instead'),
    ),
    el(
      'section',
      { class: 'result', 'data-r': 'result', hidden: true, 'aria-labelledby': 'result-h' },
      el('h2', { id: 'result-h', tabindex: '-1', 'data-r': 'result-h' }, 'Your link is ready'),
      el(
        'div',
        { class: 'link-row' },
        el('input', { readonly: true, 'data-r': 'link', 'aria-label': 'Your link' }),
        el('button', { type: 'button', 'data-r': 'copy' }, 'Copy'),
      ),
      el(
        'div',
        { class: 'actions' },
        el('a', { 'data-r': 'preview', class: 'button' }, 'Preview'),
        el('button', { type: 'button', 'data-r': 'share', hidden: true }, 'Share'),
        el('button', { type: 'button', 'data-r': 'again' }, 'Make another'),
        el('button', { type: 'button', class: 'danger', 'data-r': 'delete' }, 'Delete this link'),
      ),
      el('p', { class: 'status', role: 'status', 'data-r': 'result-status' }),
    ),
    el(
      'section',
      { class: 'my-links', 'data-r': 'my-links', hidden: true, 'aria-labelledby': 'my-links-h' },
      el('h2', { id: 'my-links-h' }, 'Links you made in this browser'),
      el('ul', { 'data-r': 'my-links-list' }),
    ),
  );
  root.replaceChildren(view);

  const form = part<HTMLFormElement>(view, 'form');
  const question = part<HTMLTextAreaElement>(view, 'question');
  const counter = part(view, 'counter');
  const keyPanel = part(view, 'key-panel');
  const keyInput = part<HTMLInputElement>(view, 'key');
  const remember = part<HTMLInputElement>(view, 'remember');
  const forget = part(view, 'forget');
  const submit = part<HTMLButtonElement>(view, 'submit');
  const status = part(view, 'status');
  const error = part(view, 'error');
  const useKey = part(view, 'use-key');
  const result = part(view, 'result');
  const link = part<HTMLInputElement>(view, 'link');
  const resultStatus = part(view, 'result-status');
  const myLinks = part(view, 'my-links');
  const myLinksList = part(view, 'my-links-list');
  const bot = deps.mountBot?.(part(view, 'bot')) ?? null;
  let current: Created | null = null;
  /** The last own-key answer, paid for on the creator's account, until a link holds it (RLM.8). */
  let kept: ({ question: string } & OwnKeyAnswer) | null = null;
  keyInput.value = remembered;

  const mode = (): Mode =>
    form.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value === 'byok' ? 'byok' : 'hintwise';

  const showError = (msg: string, offerKey = false) => {
    error.textContent = msg;
    error.hidden = !msg;
    useKey.hidden = !offerKey;
  };

  const setMode = (m: Mode) => {
    form.querySelector<HTMLInputElement>(`input[name="mode"][value="${m}"]`)!.checked = true;
    keyPanel.hidden = m !== 'byok';
  };

  const deleteLink = async (code: string, token: string): Promise<void> => {
    try {
      await deps.api.deleteClip(code, token);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) throw err;
    }
    writeLinks(
      deps.storage,
      readLinks(deps.storage).filter((l) => l.code !== code),
    );
  };

  const renderLinks = () => {
    const links = readLinks(deps.storage).slice(-LINKS_SHOWN).reverse();
    myLinks.hidden = links.length === 0;
    myLinksList.replaceChildren(
      ...links.map((l) => {
        const del = el('button', { type: 'button', class: 'link-button danger' }, 'Delete');
        del.setAttribute('aria-label', `Delete the link for “${l.question ?? l.code}”`);
        del.addEventListener('click', () => {
          void deleteLink(l.code, l.deleteToken)
            .then(renderLinks)
            .catch((err: unknown) => {
              del.textContent = 'Could not delete';
              del.title = errorMessage(err);
            });
        });
        return el('li', {}, el('a', { href: clipPath(l.code) }, l.question ?? l.code), ' ', del);
      }),
    );
  };

  question.addEventListener('input', () => {
    const n = charCount(question.value.trim());
    counter.textContent = `${n} / ${MAX_QUESTION_CHARS}`;
    counter.classList.toggle('over', n > MAX_QUESTION_CHARS);
  });

  form.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).name === 'mode') setMode(mode());
  });

  forget.addEventListener('click', () => {
    write(deps.storage, KEY_STORAGE, null);
    keyInput.value = '';
    remember.checked = false;
    forget.hidden = true;
  });

  useKey.addEventListener('click', () => {
    setMode('byok');
    showError('');
    keyInput.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void createLink();
  });

  async function createLink(): Promise<void> {
    showError('');
    const check = checkQuestion(question.value);
    if (!check.ok) {
      showError(check.message);
      question.focus();
      return;
    }
    const tone = (form.querySelector<HTMLInputElement>('input[name="tone"]:checked')?.value ?? 'snarky') as Tone;
    const m = mode();
    const key = keyInput.value.trim();
    if (m === 'byok' && !looksLikeKey(key)) {
      showError('That does not look like an Anthropic API key. It starts with sk-ant-.');
      keyInput.focus();
      return;
    }
    const turnstileToken = bot?.token();
    if (bot && !turnstileToken) {
      showError('The robot check has not finished yet. Wait a moment, then try again.');
      return;
    }
    if (m === 'byok') {
      write(deps.storage, KEY_STORAGE, remember.checked ? key : null);
      forget.hidden = !remember.checked;
    }

    submit.disabled = true;
    status.textContent = m === 'byok' ? 'Asking Claude with your key…' : 'Asking Claude…';
    try {
      let created: Created;
      if (m === 'byok') {
        if (kept?.question !== check.question) kept = { question: check.question, ...(await ask(key, check.question)) };
        const { answer, model, answerMs } = kept;
        status.textContent = 'Saving your link…';
        created = await deps.api.createClip({
          question: check.question,
          tone,
          source: 'byok',
          answer,
          model,
          ...(answerMs === undefined ? {} : { answerMs }),
          turnstileToken,
        });
        kept = null;
      } else {
        created = await deps.api.createClip({ question: check.question, tone, turnstileToken });
      }
      current = created;
      writeLinks(deps.storage, [
        ...readLinks(deps.storage),
        {
          code: created.code,
          deleteToken: created.deleteToken,
          createdAt: now().toISOString(),
          question: [...check.question].slice(0, 80).join(''),
        },
      ]);
      link.value = deps.origin + clipPath(created.code);
      part<HTMLAnchorElement>(view, 'preview').href = clipPath(created.code);
      part(view, 'share').hidden = !deps.share;
      resultStatus.textContent =
        check.removed > 0
          ? `${check.removed} invisible character${check.removed === 1 ? ' was' : 's were'} removed from the question.`
          : '';
      status.textContent = '';
      form.hidden = true;
      result.hidden = false;
      renderLinks();
      part(view, 'result-h').focus();
      track('link_created', { tone, source: m });
    } catch (err) {
      status.textContent = '';
      // The own key helps when the free answers are used up or switched off (RLM.5).
      const offerKey = m === 'hintwise' && err instanceof ApiError && (err.code === 'cap' || err.code === 'not-configured');
      const keptNote =
        m === 'byok' && kept?.question === check.question
          ? ' Your answer is kept: complete the check, then press Create link again. Anthropic will not be asked again.'
          : '';
      showError(errorMessage(err) + keptNote, offerKey);
    } finally {
      submit.disabled = false;
      bot?.reset();
    }
  }

  part(view, 'copy').addEventListener('click', () => {
    link.select();
    void (deps.clipboard?.writeText(link.value) ?? Promise.reject(new Error('no clipboard')))
      .then(() => (resultStatus.textContent = 'Copied.'))
      .catch(() => (resultStatus.textContent = 'Select the link and copy it.'));
  });

  part(view, 'share').addEventListener('click', () => {
    void deps.share?.({ title: 'Let Me Claude That', url: link.value }).catch(() => undefined);
  });

  part(view, 'again').addEventListener('click', () => {
    current = null;
    question.value = '';
    question.dispatchEvent(new Event('input'));
    result.hidden = true;
    form.hidden = false;
    question.focus();
  });

  part(view, 'delete').addEventListener('click', () => {
    if (!current) return;
    const { code, deleteToken } = current;
    void deleteLink(code, deleteToken)
      .then(() => {
        current = null;
        link.value = '';
        resultStatus.textContent = 'Deleted. The link no longer works.';
        renderLinks();
      })
      .catch((err: unknown) => (resultStatus.textContent = errorMessage(err)));
  });

  renderLinks();
}
