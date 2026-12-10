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

export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false, gfm: true }) as string;
  const clean = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    // No images (tracking pixels), no forms, no frames, no inline styles.
    FORBID_TAGS: ['img', 'style', 'form', 'input', 'button', 'iframe', 'video', 'audio', 'svg', 'math'],
    FORBID_ATTR: ['style'],
  });
  // A template's content is inert: nothing in it loads or runs.
  const box = document.createElement('template');
  box.innerHTML = clean;
  for (const a of [...box.content.querySelectorAll('a')]) {
    a.replaceWith(document.createTextNode(linkText(a.textContent ?? '', a.getAttribute('href') ?? '')));
  }
  return box.innerHTML;
}
