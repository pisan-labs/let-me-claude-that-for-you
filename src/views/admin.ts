/**
 * The admin panel (/admin): every stored link, newest first, with search by
 * question and delete. Only for HintWise admins: the function checks the
 * session and the admin list on every request (netlify/functions/lib/
 * admin-auth.ts), so this page shows what the API gives it and nothing more.
 *
 * The API answers the store a share at a time (lib/admin.ts, "Paging through
 * the store"); the page asks again with the cursor until the store is read,
 * then shows the links sorted newest first, PAGE_SIZE at a time. After
 * MAX_PAGES requests in one go it stops and offers to read on.
 *
 * Every question and answer is shown as text (el() and textContent), never
 * as HTML.
 */
import { ApiError } from '../lib/api';
import type { AdminApi } from '../lib/admin-api';
import { el, part } from '../lib/dom';
import { clipPath } from '../lib/links';
import { MAX_SEARCH_CHARS, newestFirst, type AdminClip } from '../shared/admin';
import { CAPTIONS } from '../shared/tones';

export const PAGE_SIZE = 50;
export const MAX_PAGES = 40;

export interface AdminPerson {
  email: string;
}

export interface AdminViewDeps {
  api: AdminApi;
  /**
   * Calls back with the signed-in person (or null) now and whenever that
   * person changes; returns the unsubscribe function. null when the build
   * has no sign-in (no Supabase env).
   */
  onSession: ((cb: (person: AdminPerson | null) => void) => () => void) | null;
  /** The current session token (the Supabase client keeps it fresh). */
  token: () => Promise<string | null>;
  origin: string;
  formatTime?: (iso: string) => string;
  pageSize?: number;
  maxPages?: number;
}

export function sourceLabel(source: AdminClip['source']): string {
  return source === 'byok' ? 'Own key' : 'Free (HintWise)';
}

export function defaultFormatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export function mountAdmin(root: HTMLElement, deps: AdminViewDeps): { destroy(): void } {
  const pageSize = deps.pageSize ?? PAGE_SIZE;
  const maxPages = deps.maxPages ?? MAX_PAGES;
  const formatTime = deps.formatTime ?? defaultFormatTime;

  root.replaceChildren(
    el('h1', {}, 'Admin: every link'),
    el('p', { class: 'lede' }, 'Every link on Let Me Claude That, newest first. Only HintWise admins can see this page.'),
    el('p', { 'data-r': 'gate', class: 'admin-gate' }),
    el(
      'section',
      { 'data-r': 'panel', 'aria-label': 'Links', hidden: true },
      el(
        'form',
        { 'data-r': 'search', role: 'search', class: 'admin-search' },
        el('label', { for: 'admin-q', class: 'field-label' }, 'Search questions'),
        el(
          'div',
          { class: 'admin-search-row' },
          el('input', { id: 'admin-q', 'data-r': 'q', type: 'search', maxlength: String(MAX_SEARCH_CHARS), autocomplete: 'off' }),
          el('button', { type: 'submit', class: 'primary' }, 'Search'),
        ),
      ),
      el('p', { 'data-r': 'status', class: 'status', role: 'status', tabindex: '-1' }),
      el('p', { 'data-r': 'error', class: 'error', role: 'alert' }),
      el('div', { class: 'actions' }, el('button', { type: 'button', 'data-r': 'resume', hidden: true }, 'Try again')),
      el('ol', { 'data-r': 'list', class: 'admin-list' }),
      el('div', { class: 'actions' }, el('button', { type: 'button', 'data-r': 'more', hidden: true }, `Show ${pageSize} more`)),
    ),
  );

  const gate = part(root, 'gate');
  const panel = part(root, 'panel');
  const form = part<HTMLFormElement>(root, 'search');
  const q = part<HTMLInputElement>(root, 'q');
  const status = part(root, 'status');
  const error = part(root, 'error');
  const resume = part<HTMLButtonElement>(root, 'resume');
  const list = part<HTMLOListElement>(root, 'list');
  const more = part<HTMLButtonElement>(root, 'more');

  let person: AdminPerson | null = null;
  /** Bumped by every new run, sign-in change or destroy: an older run stops. */
  let generation = 0;
  let clips: AdminClip[] = [];
  let query = '';
  let cursor: string | null = null;
  let scanned = 0;
  let finished = false;
  let running = false;
  let shown = pageSize;
  const items = new Map<string, HTMLLIElement>();

  function showGate(text: string): void {
    generation++;
    running = false;
    gate.textContent = text;
    gate.hidden = false;
    panel.hidden = true;
    clips = [];
    items.clear();
    list.replaceChildren();
  }

  function summary(): string {
    const n = clips.length;
    const what = query ? `${plural(n, 'link matches', 'links match')} “${query}”` : plural(n, 'link', 'links');
    const showing = n > shown ? ` Showing the newest ${shown.toLocaleString('en')}.` : '';
    if (running) return `Reading links… ${plural(scanned, 'link', 'links')} read so far.`;
    if (!finished) return `${what} in the first ${plural(scanned, 'link', 'links')} read.${showing}`;
    return `${what}.${showing}`;
  }

  function item(c: AdminClip): HTMLLIElement {
    const path = clipPath(c.code);
    const del = el('button', { type: 'button', class: 'link-button danger', 'data-r': 'delete' }, 'Delete', el('span', { class: 'visually-hidden' }, ` link ${c.code}`));
    const confirm = el('button', { type: 'button', class: 'danger-solid', 'data-r': 'confirm' }, 'Delete link');
    const cancel = el('button', { type: 'button', 'data-r': 'cancel' }, 'Cancel');
    const rowError = el('p', { class: 'error', 'data-r': 'row-error', role: 'alert' });
    const ask = el(
      'div',
      { class: 'admin-confirm', 'data-r': 'ask', role: 'group', 'aria-label': `Delete link ${c.code}?`, hidden: true },
      el('p', {}, 'Delete this link for everyone? Its address stops working at once. This cannot be undone.'),
      el('div', { class: 'actions' }, confirm, cancel),
      rowError,
    );
    const li = el(
      'li',
      { class: 'admin-item', 'data-code': c.code },
      el('p', { class: 'admin-question' }, c.question),
      el('p', { class: 'admin-answer' }, c.answerStart + (c.answerCut ? '…' : '')),
      el(
        'p',
        { class: 'admin-meta' },
        `${CAPTIONS[c.tone]?.label ?? c.tone} · ${sourceLabel(c.source)} · `,
        el('time', { datetime: c.createdAt }, formatTime(c.createdAt)),
      ),
      el('p', { class: 'admin-link' }, el('a', { href: path }, `${deps.origin}${path}`)),
      el('div', { class: 'actions' }, del),
      ask,
    );
    del.addEventListener('click', () => {
      ask.hidden = false;
      del.hidden = true;
      rowError.textContent = '';
      cancel.focus();
    });
    cancel.addEventListener('click', () => {
      ask.hidden = true;
      del.hidden = false;
      del.focus();
    });
    confirm.addEventListener('click', () => void remove(c.code, confirm, cancel, rowError));
    return li;
  }

  function render(): void {
    status.textContent = summary();
    const visible = clips.slice(0, shown);
    let ref = list.firstChild;
    for (const c of visible) {
      let li = items.get(c.code);
      if (!li) {
        li = item(c);
        items.set(c.code, li);
      }
      if (li === ref) ref = ref.nextSibling;
      else list.insertBefore(li, ref);
    }
    while (ref) {
      const next = ref.nextSibling;
      ref.remove();
      ref = next;
    }
    more.hidden = clips.length <= shown;
    resume.hidden = running || finished;
  }

  /** What a refused request means for the whole page; true when it was handled that way. */
  function refused(err: unknown): boolean {
    if (err instanceof ApiError && err.status === 401) {
      showGate('Your sign-in has expired. Sign in again to see the links.');
      return true;
    }
    if (err instanceof ApiError && err.status === 403) {
      showGate(`${person?.email || 'This account'} is not a HintWise admin, so no links are shown. Sign in with an admin account.`);
      return true;
    }
    return false;
  }

  async function run(fresh: boolean): Promise<void> {
    const mine = ++generation;
    if (fresh) {
      clips = [];
      cursor = null;
      scanned = 0;
      finished = false;
      shown = pageSize;
      items.clear();
      list.replaceChildren();
    }
    running = true;
    error.textContent = '';
    render();
    const seen = new Set(clips.map((c) => c.code));
    try {
      for (let i = 0; i < maxPages; i++) {
        const token = await deps.token();
        if (mine !== generation) return;
        if (!token) {
          showGate('Your sign-in has expired. Sign in again to see the links.');
          return;
        }
        const page = await deps.api.list({ cursor, q: query }, token);
        if (mine !== generation) return;
        gate.hidden = true;
        panel.hidden = false;
        for (const c of page.clips) {
          if (!seen.has(c.code)) {
            seen.add(c.code);
            clips.push(c);
          }
        }
        scanned += page.scanned;
        cursor = page.cursor;
        if (cursor === null) {
          finished = true;
          break;
        }
        status.textContent = summary();
      }
    } catch (err) {
      if (mine !== generation) return;
      if (refused(err)) return;
      gate.hidden = true;
      panel.hidden = false;
      error.textContent = `Could not read the links: ${err instanceof Error ? err.message : String(err)}`;
    }
    if (mine !== generation) return;
    running = false;
    clips.sort(newestFirst);
    resume.textContent = error.textContent ? 'Try again' : 'Read on';
    render();
  }

  async function remove(code: string, confirm: HTMLButtonElement, cancel: HTMLButtonElement, rowError: HTMLElement): Promise<void> {
    confirm.disabled = true;
    cancel.disabled = true;
    rowError.textContent = '';
    try {
      const token = await deps.token();
      if (!token) throw new ApiError(401, 'signed-out', 'Sign in again.');
      await deps.api.remove(code, token);
    } catch (err) {
      if (refused(err)) return;
      confirm.disabled = false;
      cancel.disabled = false;
      rowError.textContent = `Could not delete it: ${err instanceof Error ? err.message : String(err)}`;
      return;
    }
    clips = clips.filter((c) => c.code !== code);
    items.get(code)?.remove();
    items.delete(code);
    render();
    status.textContent = `Deleted the link ${clipPath(code)}. ${summary()}`;
    status.focus();
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    query = q.value.trim();
    void run(true);
  });
  more.addEventListener('click', () => {
    shown += pageSize;
    render();
  });
  resume.addEventListener('click', () => void run(false));

  if (!deps.onSession) {
    showGate('Sign-in is not set up for this build of the site, so the admin panel is off.');
    return { destroy: () => void generation++ };
  }

  const unsubscribe = deps.onSession((p) => {
    person = p;
    if (!p) {
      showGate('This page is for HintWise admins. Sign in with Google or an email code (at the top right) to see every link.');
      return;
    }
    showGate(`Checking that ${p.email || 'this account'} is a HintWise admin…`);
    query = '';
    q.value = '';
    void run(true);
  });

  return {
    destroy() {
      generation++;
      unsubscribe();
    },
  };
}
