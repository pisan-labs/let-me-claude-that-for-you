/**
 * Answers are Markdown from a model, or, for own-key links, text the creator
 * sent: untrusted either way, and a free answer can repeat text the creator
 * dictated in the question. Rendered with marked, then sanitised.
 *
 * Links are never clickable (PLAN.md, section 8, "Forged answers"): each
 * anchor becomes plain text that shows its full address, so a link the
 * creator chose cannot pass as one Claude recommends.
 */
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { stripInvisible } from '../shared/text';

/**
 * How a link reads in an answer: the address alone when the link's text is
 * that address (a bare URL), else the text followed by the full address.
 */
export function linkText(text: string, href: string): string {
  if (!href) return text;
  const t = text.trim();
  if (t === href || t === href.replace(/^(?:https?:\/\/|mailto:)/i, '')) return href;
  return `${text} (${href})`;
}

/**
 * Deeper list or quote nesting than any real answer has. marked parses
 * nesting recursively: 2,000 levels on one line overflow its stack, and some
 * such lines take many seconds to fail (review round 1, RLM.2).
 */
export const MAX_NESTING = 32;

/** One list or quote marker at the start of a line, with what follows it. */
const MARKER = /[ \t]*(?:>[ \t]?|(?:[-*+]|\d{1,9}[.)])[ \t]+)/y;

/** The most list and quote markers that open any one line: linear in the text. */
export function nestingDepth(md: string): number {
  let deepest = 0;
  let lineStart = 0;
  while (lineStart <= md.length) {
    let end = md.indexOf('\n', lineStart);
    if (end === -1) end = md.length;
    let depth = 0;
    MARKER.lastIndex = lineStart;
    while (MARKER.lastIndex < end && MARKER.test(md)) depth += 1;
    deepest = Math.max(deepest, depth);
    lineStart = end + 1;
  }
  return deepest;
}

/**
 * An allow-list, not a block-list (RLM.9): what marked makes for an answer,
 * and nothing else. So no images (tracking pixels), forms, frames or styles,
 * and no id or name that could shadow the page's own. Anchors are let in only
 * to be turned into text below.
 */
export const ALLOWED_TAGS: readonly string[] = [
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'em', 'b', 'i', 'del', 's', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a',
];
const ALLOWED_ATTR: readonly string[] = ['href', 'start', 'align'];

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** The answer as escaped text, line breaks kept: no Markdown, no markup. */
export function plainHtml(text: string): string {
  return `<p>${stripInvisible(text).text.replace(/[&<>"']/g, (c) => ESCAPES[c]).replace(/\n/g, '<br>')}</p>`;
}

export function renderMarkdown(md: string): string {
  if (nestingDepth(md) > MAX_NESTING) return plainHtml(md);
  let html: string;
  try {
    html = marked.parse(md, { async: false, gfm: true }) as string;
  } catch {
    return plainHtml(md);
  }
  // DOMPurify keeps aria-* and data-* whatever ALLOWED_ATTR says, so an
  // answer could give a screen reader other words (TR-lmct-2, RIC.3).
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...ALLOWED_TAGS],
    ALLOWED_ATTR: [...ALLOWED_ATTR],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
  });
  // A template's content is inert: nothing in it loads or runs.
  const box = document.createElement('template');
  box.innerHTML = clean;
  for (const a of [...box.content.querySelectorAll('a')]) {
    a.replaceWith(document.createTextNode(linkText(a.textContent ?? '', a.getAttribute('href') ?? '')));
  }
  // marked and the HTML parser decode entities after the function cleaned the
  // answer, so `&#x202E;` or `&#xE0041;` would put back what it removed
  // (RLM.2-1). Clean every text node, link text and addresses included.
  const walker = document.createTreeWalker(box.content, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    text.data = stripInvisible(text.data).text;
  }
  return box.innerHTML;
}
