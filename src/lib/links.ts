import { CODE_LENGTH } from '../shared/clip';

/** claude.ai's new-chat page with the question filled in; the person still presses send. */
export function claudeUrl(question: string): string {
  return 'https://claude.ai/new?q=' + encodeURIComponent(question);
}

/** The same in the desktop app (Anthropic's "Open Claude Desktop with a link"). */
export function desktopUrl(question: string): string {
  return 'claude://claude.ai/new?q=' + encodeURIComponent(question);
}

export function clipPath(code: string): string {
  return `/c/${code}`;
}

const CLIP_PATH = new RegExp(`^/c/([0-9A-Za-z]{${CODE_LENGTH}})/?$`);

/** The code in a replay page's path, or null. */
export function codeFromPath(pathname: string): string | null {
  return CLIP_PATH.exec(pathname)?.[1] ?? null;
}
