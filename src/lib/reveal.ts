/**
 * Reveals rendered HTML a little at a time, so the answer is parsed once per
 * page and not once per frame (review round 1, RLM.2). Each frame only trims
 * text nodes and hides the elements that have nothing to show yet: linear in
 * the number of nodes, with no parsing.
 */

export interface Reveal {
  /** Shows the first `fraction` (0 to 1) of the text; 1 or more shows all. */
  show(fraction: number): void;
  /** The length of the whole text, in UTF-16 units. */
  readonly total: number;
}

interface TextPart {
  node: Text;
  full: string;
  start: number;
}

interface ElementPart {
  el: Element;
  start: number;
  hidden: boolean;
}

/** Cuts before `n`, but never between the two halves of a surrogate pair. */
function cut(s: string, n: number): string {
  if (n <= 0) return '';
  if (n >= s.length) return s;
  const code = s.charCodeAt(n - 1);
  return s.slice(0, code >= 0xd800 && code <= 0xdbff ? n - 1 : n);
}

export function revealer(root: HTMLElement): Reveal {
  const texts: TextPart[] = [];
  const elements: ElementPart[] = [];
  let total = 0;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n as Text;
      texts.push({ node: t, full: t.data, start: total });
      total += t.data.length;
    } else {
      elements.push({ el: n as Element, start: total, hidden: false });
    }
  }

  let shown = Infinity;
  return {
    total,
    show(fraction) {
      const upto = fraction >= 1 ? Infinity : Math.max(0, Math.round(total * fraction));
      if (upto === shown) return;
      shown = upto;
      for (const t of texts) {
        const want = cut(t.full, upto - t.start);
        if (t.node.data !== want) t.node.data = want;
      }
      for (const e of elements) {
        const hide = e.start >= upto;
        if (hide !== e.hidden) {
          e.hidden = hide;
          e.el.toggleAttribute('hidden', hide);
        }
      }
    },
  };
}
