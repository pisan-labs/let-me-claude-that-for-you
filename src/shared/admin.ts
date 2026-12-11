/** What the admin API (/api/admin/clips) answers, shared by the function and the admin page. */
import type { Source, Tone } from './clip';

/** One stored link as the admin panel lists it. Never the delete token's hash. */
export interface AdminClip {
  code: string;
  question: string;
  /** The first ANSWER_START_CHARS characters of the answer; `answerCut` when there is more. */
  answerStart: string;
  answerCut: boolean;
  tone: Tone;
  source: Source;
  createdAt: string;
}

/** One request's share of the store: the links read (newest first) and where to go on. */
export interface AdminPage {
  clips: AdminClip[];
  /** Links read in this request, matching or not. */
  scanned: number;
  /** Pass back to read on; null when the whole store has been read. */
  cursor: string | null;
}

export const ANSWER_START_CHARS = 200;
/** Links read per request at most (the function's time budget is the other limit). */
export const ADMIN_PAGE_DEFAULT = 150;
export const ADMIN_PAGE_MAX = 300;
/** Longest search text: a question is at most 500 characters. */
export const MAX_SEARCH_CHARS = 200;

/** The same folding on both sides: case and compatibility forms, so "Ｅｇｇ" finds "egg". */
export function foldForSearch(s: string): string {
  return s.normalize('NFKC').toLocaleLowerCase('en');
}

/** Newest first; the code breaks ties so the order is stable. */
export function newestFirst(a: Pick<AdminClip, 'createdAt' | 'code'>, b: Pick<AdminClip, 'createdAt' | 'code'>): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
}
