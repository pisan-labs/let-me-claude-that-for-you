import { describe, expect, it, vi } from 'vitest';
import { play } from '../src/lib/player';
import { manualClock } from './helpers';
import {
  ANSWER_STREAMING,
  buildTimeline,
  chars,
  collapse,
  QUESTION_TYPING,
  typing,
  words,
  type ReplayEvent,
} from '../src/lib/timeline';

const LONG_ANSWER = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');

describe('typing', () => {
  it('reveals every unit, ending with the whole text', () => {
    const { frames, end } = typing(chars('hello'), 100, QUESTION_TYPING);
    expect(frames.map((f) => f.text)).toEqual(['h', 'he', 'hel', 'hell', 'hello']);
    expect(frames[0].at).toBeGreaterThan(100);
    expect(end).toBe(frames[frames.length - 1].at);
  });

  it('groups units so a long text still fits in maxMs', () => {
    const units = chars('x'.repeat(500));
    const { frames, end } = typing(units, 0, QUESTION_TYPING);
    expect(end).toBeLessThanOrEqual(QUESTION_TYPING.maxMs + QUESTION_TYPING.minDelay);
    expect(frames[frames.length - 1].text).toHaveLength(500);
    expect(frames.length).toBeLessThan(500);
  });

  it('returns nothing for empty input', () => {
    expect(typing([], 50, QUESTION_TYPING)).toEqual({ frames: [], end: 50 });
  });
});

describe('words and chars', () => {
  it('keep the text intact when joined', () => {
    const s = 'One  two\nthree ';
    expect(words(s).join('')).toBe(s);
    expect(words('')).toEqual([]);
    expect(chars('a😀b')).toEqual(['a', '😀', 'b']);
  });
});

describe('buildTimeline', () => {
  const t = buildTimeline('How do I boil an egg?', 'Put it in **boiling** water for 9 minutes.');

  it('runs the steps in order and ends with the whole answer', () => {
    const captions = t.filter((e) => e.type === 'caption').map((e) => (e as { key: string }).key);
    expect(captions).toEqual(['step1', 'step2', 'step3', 'step4']);
    const order = ['address', 'compose', 'send', 'thinking', 'answer', 'end'];
    const firstAt = order.map((type) => t.findIndex((e) => e.type === type));
    expect([...firstAt].sort((a, b) => a - b)).toEqual(firstAt);
    const lastAnswer = t.filter((e) => e.type === 'answer').pop() as { text: string };
    expect(lastAnswer.text).toBe('Put it in **boiling** water for 9 minutes.');
    expect(t[t.length - 1].type).toBe('end');
  });

  it('is sorted by time, and its end carries no time of its own (the caption uses the real answer time)', () => {
    for (let i = 1; i < t.length; i++) expect(t[i].at).toBeGreaterThanOrEqual(t[i - 1].at);
    expect(t[t.length - 1]).toEqual({ at: t[t.length - 1].at, type: 'end' });
  });

  it('stays within about 15 s for the longest question and a long answer', () => {
    const long = buildTimeline('x'.repeat(500), LONG_ANSWER);
    const end = long[long.length - 1].at;
    expect(end).toBeLessThanOrEqual(16_000);
    expect(end).toBeGreaterThan(QUESTION_TYPING.maxMs + ANSWER_STREAMING.maxMs - 1000);
  });

  it('collapses to one of each frame type plus the one-off events', () => {
    const c = collapse(t);
    const types = c.map((e) => e.type);
    expect(types.filter((x) => x === 'answer')).toHaveLength(1);
    expect(types.filter((x) => x === 'compose')).toHaveLength(1);
    expect(types).toContain('send');
    expect(types).toContain('thinking');
    expect(types[types.length - 1]).toBe('end');
  });
});

describe('play', () => {
  const events: ReplayEvent[] = [
    { at: 0, type: 'caption', key: 'step1' },
    { at: 100, type: 'compose', text: 'a' },
    { at: 200, type: 'compose', text: 'ab' },
    { at: 300, type: 'send' },
    { at: 400, type: 'end' },
  ];

  it('applies events at their times and finishes', () => {
    const { clock, advance, pending } = manualClock();
    const seen: string[] = [];
    const p = play(events, (e) => seen.push(e.type), clock);
    advance(150);
    expect(seen).toEqual(['caption', 'compose']);
    expect(p.done).toBe(false);
    advance(1000);
    expect(seen).toEqual(['caption', 'compose', 'compose', 'send', 'end']);
    expect(p.done).toBe(true);
    expect(pending()).toBe(0);
  });

  it('skip applies what is left, collapsed, and only once', () => {
    const { clock, advance } = manualClock();
    const seen: ReplayEvent[] = [];
    const p = play(events, (e) => seen.push(e), clock);
    advance(50);
    p.skip();
    p.skip();
    expect(seen.map((e) => e.type)).toEqual(['caption', 'compose', 'send', 'end']);
    expect((seen[1] as { text: string }).text).toBe('ab');
    advance(1000);
    expect(seen).toHaveLength(4);
  });

  it('one event that throws does not stop the rest, on skip or on the clock (RLM.2)', () => {
    const onError = vi.fn();
    const { clock } = manualClock();
    const seen: string[] = [];
    const apply = (e: ReplayEvent) => {
      if (e.type === 'compose' || e.type === 'caption') throw new Error('boom');
      seen.push(e.type);
    };
    const p = play(events, apply, clock, onError);
    p.skip();
    expect(seen).toEqual(['send', 'end']);
    expect(p.done).toBe(true);
    expect(onError).toHaveBeenCalledTimes(2);

    const timed = manualClock();
    const seen2: string[] = [];
    const q = play(events, (e) => (e.type === 'end' ? seen2.push('end') : apply(e)), timed.clock, onError);
    timed.advance(1000);
    expect(seen2).toEqual(['end']);
    expect(q.done).toBe(true);
  });

  it('cancel stops without applying more', () => {
    const { clock, advance } = manualClock();
    const seen: string[] = [];
    const p = play(events, (e) => seen.push(e.type), clock);
    p.cancel();
    advance(1000);
    expect(seen).toEqual([]);
    expect(p.done).toBe(true);
  });
});
