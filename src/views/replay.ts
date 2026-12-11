/** The recipient's page: the mock chat replays the question and Claude's answer. */
import { ApiError, type Api } from '../lib/api';
import { el, part } from '../lib/dom';
import { claudeUrl, desktopUrl } from '../lib/links';
import { renderMarkdown } from '../lib/markdown';
import { play, realClock, type Clock, type Playback } from '../lib/player';
import { revealer, type Reveal } from '../lib/reveal';
import { track } from '../lib/track';
import { buildTimeline, type CursorTarget, type ReplayEvent } from '../lib/timeline';
import { isAnswerMs, type PublicClip } from '../shared/clip';
import { tipsFor } from '../shared/tips';
import { CAPTIONS, punchline, type Captions } from '../shared/tones';

export interface ReplayDeps {
  api: Api;
  clock?: Clock;
  reducedMotion?: boolean;
  /** Markdown to safe HTML; tests count the calls. */
  render?: (md: string) => string;
}

const MODEL_LABELS: Record<string, string> = {
  'claude-haiku-5-5': 'Claude Haiku',
  'claude-sonnet-5-5': 'Claude Sonnet',
  'claude-opus-5-5': 'Claude Opus',
};

export function sourceLine(clip: PublicClip): string {
  if (clip.source === 'byok') {
    return 'Answered with the sender’s own Anthropic key. HintWise did not make or check this answer.';
  }
  if (clip.model === 'fake') return 'A sample answer from the test setup: no model was called.';
  const date = new Date(clip.createdAt);
  const when = Number.isNaN(date.getTime())
    ? ''
    : `, on ${date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}`;
  return `Answered by ${MODEL_LABELS[clip.model] ?? clip.model} through HintWise when this link was made${when}.`;
}

const CURSOR_SVG =
  '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 2l16 10.5-7 1.3 4 7.2-3 1.6-4-7.3L4 20z" fill="currentColor" stroke="var(--surface)" stroke-width="1.5" stroke-linejoin="round"/></svg>';

function scene(): HTMLElement {
  const cursor = el('div', { class: 'cursor hidden', 'data-r': 'cursor', 'aria-hidden': 'true' });
  cursor.innerHTML = CURSOR_SVG; // a fixed constant, not user text
  return el(
    'div',
    { class: 'stage', 'data-r': 'stage' },
    el(
      'div',
      { class: 'browser' },
      el(
        'div',
        { class: 'browser-bar' },
        el('span', { class: 'dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
        el('span', { class: 'address', 'data-r': 'address', 'aria-label': 'Address bar' }),
      ),
      el(
        'div',
        { class: 'chat' },
        el(
          'div',
          { class: 'thread' },
          el('div', { class: 'msg user', 'data-r': 'user', hidden: true }),
          el(
            'div',
            { class: 'msg assistant', 'data-r': 'assistant', hidden: true },
            el('div', { class: 'who' }, 'Claude'),
            el('div', { class: 'md', 'data-r': 'answer' }),
          ),
        ),
        el(
          'div',
          { class: 'composer', 'data-r': 'composer' },
          el('span', { class: 'composer-text', 'data-r': 'compose' }),
          el('span', { class: 'placeholder', 'data-r': 'placeholder' }, 'Ask anything…'),
          el('span', { class: 'send', 'data-r': 'send', 'aria-hidden': 'true' }, '↑'),
        ),
      ),
    ),
    cursor,
  );
}

/**
 * The tone's four step captions as a real ordered list. The captions carry
 * their own numbering ("Step 1:", "One:"), so the markers are hidden; role
 * "list" keeps the list for screen readers that drop it with list-style none.
 */
export function stepsList(captions: Captions): HTMLElement {
  return el(
    'ol',
    { class: 'steps', role: 'list', 'aria-label': 'The steps', 'data-r': 'steps' },
    ...[captions.step1, captions.step2, captions.step3, captions.step4].map((s) => el('li', {}, s)),
  );
}

/** A ready email to report a link, naming its address; never the question. */
export function reportHref(code: string): string {
  const subject = `Report a Let Me Claude That link: ${code}`;
  const body = `Link: https://letmeclaudethat.hintwise.org/c/${code}\n\nWhat is wrong with it:\n`;
  return `mailto:builder@hintwise.org?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function mountReplay(root: HTMLElement, code: string, deps: ReplayDeps): Promise<void> {
  root.replaceChildren(el('p', { class: 'loading', role: 'status' }, 'Loading…'));
  let clip: PublicClip;
  try {
    clip = await deps.api.getClip(code);
  } catch (err) {
    const notFound = err instanceof ApiError && err.status === 404;
    root.replaceChildren(
      el(
        'section',
        { class: 'missing' },
        el('h1', {}, notFound ? 'This link doesn’t work' : 'Something went wrong'),
        el(
          'p',
          {},
          notFound ? 'It may have been deleted, or the address is incomplete.' : 'The link could not be loaded. Please try again.',
        ),
        el('a', { href: '/', class: 'button primary' }, 'Make your own'),
      ),
    );
    return;
  }

  const captions = CAPTIONS[clip.tone];
  // The response is checked here too: only a sane whole number of milliseconds becomes a time.
  const punch = punchline(captions, isAnswerMs(clip.answerMs) ? clip.answerMs : undefined);
  const view = el(
    'section',
    { class: 'replay', 'aria-labelledby': 'replay-h' },
    el('h1', { id: 'replay-h', class: 'visually-hidden' }, 'Someone asked Claude for you'),
    el('p', { class: 'caption', 'aria-live': 'polite', 'data-r': 'caption' }),
    // Reduced motion skips the replay, so the steps it would have played are listed (PLAN section 2).
    deps.reducedMotion ? stepsList(captions) : null,
    // An own-key answer is the creator's to word: say so before any of it plays (RLM.1).
    clip.source === 'byok' ? el('p', { class: 'source byok-note', 'data-r': 'byok-note' }, sourceLine(clip)) : null,
    scene(),
    el('div', { class: 'controls', 'data-r': 'controls' }, el('button', { type: 'button', 'data-r': 'skip' }, 'Skip to the answer')),
    el(
      'div',
      { class: 'after', 'data-r': 'after', hidden: true },
      el('p', { class: 'after-line' }, captions.after),
      clip.tone === 'teach'
        ? el(
            'div',
            { class: 'tips', 'data-r': 'tips' },
            el('h2', {}, 'Asking well'),
            el('ul', {}, ...tipsFor(clip.question).map((t) => el('li', {}, t))),
          )
        : null,
      el('p', { class: 'source', 'data-r': 'source' }, sourceLine(clip)),
      el(
        'p',
        { class: 'written-by' },
        'The question was written by whoever sent you this link. ',
        el('a', { href: reportHref(clip.code), 'data-r': 'report' }, 'Report this link'),
      ),
      el(
        'div',
        { class: 'actions' },
        el(
          'a',
          { class: 'button primary', href: claudeUrl(clip.question), target: '_blank', rel: 'noopener', 'data-r': 'continue' },
          'Continue in Claude',
        ),
        el('a', { class: 'button', href: desktopUrl(clip.question), 'data-r': 'desktop' }, 'Open in the desktop app'),
        el('button', { type: 'button', 'data-r': 'replay' }, 'Replay'),
        el('a', { class: 'button', href: '/' }, 'Make your own'),
      ),
    ),
  );
  root.replaceChildren(view);

  const caption = part(view, 'caption');
  const stage = part(view, 'stage');
  const address = part(view, 'address');
  const compose = part(view, 'compose');
  const placeholder = part(view, 'placeholder');
  const user = part(view, 'user');
  const assistant = part(view, 'assistant');
  const answer = part(view, 'answer');
  const cursor = part(view, 'cursor');
  const after = part(view, 'after');
  const controls = part(view, 'controls');
  const targets: Record<Exclude<CursorTarget, 'hidden'>, HTMLElement> = {
    composer: part(view, 'composer'),
    send: part(view, 'send'),
  };

  const render = deps.render ?? renderMarkdown;
  let answerHtml: string | undefined;
  let reveal: Reveal | null = null;

  const moveCursor = (target: CursorTarget) => {
    cursor.classList.toggle('hidden', target === 'hidden');
    if (target === 'hidden') return;
    const s = stage.getBoundingClientRect();
    const r = targets[target].getBoundingClientRect();
    const x = r.left - s.left + (target === 'send' ? r.width / 2 : 24);
    const y = r.top - s.top + r.height / 2;
    cursor.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };

  const reset = () => {
    caption.textContent = '';
    address.textContent = '';
    compose.textContent = '';
    placeholder.hidden = false;
    user.hidden = true;
    user.textContent = '';
    assistant.hidden = true;
    answer.replaceChildren();
    answer.classList.remove('thinking');
    reveal = null;
    after.hidden = true;
    controls.hidden = false;
    moveCursor('hidden');
  };

  const apply = (e: ReplayEvent) => {
    switch (e.type) {
      case 'caption':
        caption.textContent = captions[e.key];
        break;
      case 'address':
        address.textContent = e.text;
        break;
      case 'cursor':
        moveCursor(e.target);
        break;
      case 'compose':
        compose.textContent = e.text;
        placeholder.hidden = e.text.length > 0;
        break;
      case 'send':
        user.textContent = clip.question;
        user.hidden = false;
        compose.textContent = '';
        placeholder.hidden = false;
        break;
      case 'thinking':
        assistant.hidden = false;
        answer.classList.add('thinking');
        answer.textContent = '…';
        break;
      case 'answer':
        // Rendered once per page, then revealed by the share of the text each frame holds.
        if (!reveal) {
          answer.classList.remove('thinking');
          answerHtml ??= render(clip.answer);
          answer.innerHTML = answerHtml; // sanitised in renderMarkdown
          reveal = revealer(answer);
        }
        reveal.show(e.text.length / clip.answer.length);
        break;
      case 'end':
        caption.textContent = punch;
        moveCursor('hidden');
        controls.hidden = true;
        after.hidden = false;
        track('replay_finished', { tone: clip.tone });
        break;
    }
  };

  const timeline = buildTimeline(clip.question, clip.answer);
  let playback: Playback | null = null;
  const start = () => {
    playback?.cancel();
    reset();
    playback = play(timeline, apply, deps.clock ?? realClock);
    if (deps.reducedMotion) playback.skip();
  };

  part(view, 'skip').addEventListener('click', () => {
    track('replay_skipped', { tone: clip.tone });
    playback?.skip();
  });
  part(view, 'continue').addEventListener('click', () => track('continue_in_claude', { tone: clip.tone }));
  part(view, 'replay').addEventListener('click', start);
  start();
}
