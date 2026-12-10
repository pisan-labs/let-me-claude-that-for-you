/**
 * Answers are Markdown from a model, or, for own-key links, text the creator
 * sent: untrusted either way. Rendered with marked, then sanitised.
 */
import DOMPurify from 'dompurify';
import { marked } from 'marked';

let hooked = false;

function addLinkHook(): void {
  if (hooked) return;
  hooked = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('rel', 'noopener nofollow ugc');
      node.setAttribute('target', '_blank');
    }
  });
}

export function renderMarkdown(md: string): string {
  addLinkHook();
  const html = marked.parse(md, { async: false, gfm: true }) as string;
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    // No images (tracking pixels), no forms, no frames, no inline styles.
    FORBID_TAGS: ['img', 'style', 'form', 'input', 'button', 'iframe', 'video', 'audio', 'svg', 'math'],
    FORBID_ATTR: ['style'],
  });
}
