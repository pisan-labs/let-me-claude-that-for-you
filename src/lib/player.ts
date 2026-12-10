/** Schedules a timeline's events; Skip applies what is left at once. */
import { collapse, type ReplayEvent } from './timeline';

export interface Clock {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

export const realClock: Clock = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id as number),
};

export interface Playback {
  /** Jump to the end: apply the remaining events, collapsed. */
  skip(): void;
  /** Stop without applying anything more. */
  cancel(): void;
  readonly done: boolean;
}

/**
 * Plays the events through `apply`. An event that throws is reported and
 * skipped, so the rest still play and `end` always arrives (RLM.2).
 */
export function play(
  events: ReplayEvent[],
  apply: (e: ReplayEvent) => void,
  clock: Clock = realClock,
  onError: (err: unknown) => void = (err) => console.error(err),
): Playback {
  const pending = new Map<number, unknown>();
  let done = false;

  const safely = (e: ReplayEvent) => {
    try {
      apply(e);
    } catch (err) {
      onError(err);
    }
  };

  const finish = () => {
    done = true;
    for (const id of pending.values()) clock.clearTimeout(id);
    pending.clear();
  };

  events.forEach((e, i) => {
    const id = clock.setTimeout(() => {
      pending.delete(i);
      safely(e);
      if (e.type === 'end') finish();
    }, e.at);
    pending.set(i, id);
  });

  return {
    skip() {
      if (done) return;
      const left = [...pending.keys()].sort((a, b) => a - b).map((i) => events[i]);
      finish();
      for (const e of collapse(left)) safely(e);
    },
    cancel: finish,
    get done() {
      return done;
    },
  };
}
