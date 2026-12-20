// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { marked } from 'marked';
import { MAX_NESTING, nestingDepth, renderMarkdown } from '../src/lib/markdown';

describe('renderMarkdown', () => {
  it('renders lists, emphasis and code', () => {
    const html = renderMarkdown('**Yes.**\n\n- one\n- two\n\n```\nx = 1\n```');
    expect(html).toContain('<strong>Yes.</strong>');
    expect(html).toContain('<li>one</li>');
    expect(html).toContain('<pre><code>x = 1');
  });

  it('removes scripts, event handlers, images, styles and javascript: links', () => {
    const html = renderMarkdown(
      [
        '<script>alert(1)</script>',
        '',
        '<p onclick="x()" style="color:red">hi</p>',
        '',
        '![t](https://evil.example/p.gif)',
        '',
        '[click](javascript:alert(1))',
      ].join('\n'),
    );
    expect(html).not.toMatch(/<script|onclick|style=|<img|href="javascript:/i);
    expect(html).toContain('hi');
    expect(html).toContain('click');
  });

  it('shows a link as plain text with its full address, never as an anchor (RLM.1)', () => {
    const html = renderMarkdown('Claude says: visit [here](https://evil.example/login) now.');
    expect(html).not.toMatch(/<a[\s>]/i);
    expect(html).toContain('here (https://evil.example/login)');
    const box = document.createElement('div');
    box.innerHTML = html;
    expect(box.querySelector('a, [href]')).toBeNull();
  });

  it('shows a bare address once, as text (the nearest case that already showed the address)', () => {
    const html = renderMarkdown('See https://claude.ai/new for more.');
    expect(html).not.toMatch(/<a[\s>]/i);
    expect(html).toContain('See https://claude.ai/new for more.');
    expect(renderMarkdown('<https://claude.ai>')).toContain('https://claude.ai');
    expect(renderMarkdown('www.example.com')).toContain('http://www.example.com');
    expect(renderMarkdown('www.example.com')).not.toContain('www.example.com (');
  });

  it('turns raw HTML anchors, mailto links and look-alike link text into text too', () => {
    const raw = renderMarkdown('<a href="https://evil.example/x" target="_self">https://claude.ai/verify</a>');
    expect(raw).not.toMatch(/<a[\s>]/i);
    expect(raw).toContain('https://claude.ai/verify (https://evil.example/x)');
    expect(renderMarkdown('[mail me](mailto:a@evil.example)')).toContain('mail me (mailto:a@evil.example)');
    expect(renderMarkdown('[**bold** text](https://evil.example)')).toContain('bold text (https://evil.example)');
    // A javascript: link loses its address in the sanitiser, and keeps only its text.
    const js = renderMarkdown('[click](javascript:alert(1))');
    expect(js).toContain('click');
    expect(js).not.toContain('javascript');
  });

  it('removes invisible characters that entities put back, in text and in a shown address (RLM.2-1)', () => {
    const text = (html: string) => {
      const box = document.createElement('div');
      box.innerHTML = html;
      return (box.textContent ?? '').trim();
    };
    expect(text(renderMarkdown('abc&#xE0041;'))).toBe('abc');
    expect(text(renderMarkdown('[a](https://e.example/&#x202E;moc.elgoog)'))).toBe('a (https://e.example/moc.elgoog)');
    // Other forms of the same input: decimal and named entities, link text, raw HTML, code.
    expect(text(renderMarkdown('abc&#917569;def&shy;g&zwnj;h'))).toBe('abcdefgh');
    expect(text(renderMarkdown('[go&#x202E;elgoog](https://e.example)'))).toBe('goelgoog (https://e.example)');
    expect(text(renderMarkdown('<a href="https://e.example/&#x2066;x">y&#xFE01;</a>'))).toBe('y (https://e.example/x)');
    expect(text(renderMarkdown('`a&#x200B;b`'))).toBe('a&#x200B;b'); // shown as typed, nothing decoded
    expect(text(renderMarkdown('    c\u202Ed'))).toBe('cd'); // a raw one in a code block
    // The reserved, unassigned default-ignorables as entities (RIC.1).
    expect(text(renderMarkdown('a&#xE0200;&#xE0080;&#x2065;&#xFFF0;b'))).toBe('ab');
    // The plain-text fallback is cleaned too.
    expect(text(renderMarkdown('- '.repeat(40) + 'x\u202Ey'))).toContain('xy');
  });

  it('drops aria-* and data-* attributes, so their values cannot carry characters or other words (TR-lmct-2, RIC.3)', () => {
    const html = renderMarkdown('<p aria-label="a&#xE0041;&#x202E;b" data-x="&#x202E;" aria-hidden="true" data-r="skip">y</p>');
    expect(html).toBe('<p>y</p>');
    // The attributes an answer needs stay.
    expect(renderMarkdown('3. three\n4. four')).toContain('<ol start="3">');
    expect(renderMarkdown('| a |\n|:-:|\n| b |')).toContain('align="center"');
  });

  it('keeps visible entities, emoji selectors and joiners as they were', () => {
    const box = document.createElement('div');
    box.innerHTML = renderMarkdown('Tom &amp; Jerry &#x41; ❤&#xFE0F; 👨\u200D👩\u200D👧 [a](https://e.example/q?x=1&amp;y=2)');
    expect(box.textContent?.trim()).toBe('Tom & Jerry A ❤️ 👨\u200D👩\u200D👧 a (https://e.example/q?x=1&y=2)');
  });

  it('keeps any text an answer puts in the address as text, not markup', () => {
    const html = renderMarkdown('[x](https://evil.example/"><b>y</b>)');
    const box = document.createElement('div');
    box.innerHTML = html;
    expect(box.querySelector('a, b')).toBeNull();
  });

  it('falls back to plain text when an answer nests too deep to parse (RLM.2)', () => {
    for (const deep of ['- '.repeat(2000) + 'x', '> - '.repeat(2000) + 'x']) {
      const html = renderMarkdown(deep);
      const box = document.createElement('div');
      box.innerHTML = html;
      expect(box.textContent).toContain('x');
      expect(box.querySelector('ul, blockquote')).toBeNull();
    }
    // The nearest case that parsed before still renders as Markdown.
    expect(renderMarkdown('- '.repeat(MAX_NESTING) + 'x')).toContain('<ul>');
    expect(renderMarkdown('- '.repeat(MAX_NESTING + 1) + 'x')).not.toContain('<ul>');
    expect(renderMarkdown('<b>&</b> [a](https://e.example)\nline')).toContain('<b>&amp;</b>');
  });

  it('escapes the plain-text fallback', () => {
    const html = renderMarkdown('- '.repeat(2000) + '<img src=x onerror=alert(1)> & [a](https://e.example)\nnext');
    expect(html).not.toMatch(/<img|<a[\s>]/i);
    expect(html).toContain('&lt;img');
    expect(html).toContain('<br>');
  });

  it('measures nesting per line, for lists, numbers and quotes, in linear time', () => {
    expect(nestingDepth('plain\n- one\n  - two')).toBe(1);
    expect(nestingDepth('- 1. > - x')).toBe(4);
    expect(nestingDepth('>>>> x')).toBe(4);
    expect(nestingDepth('-x\n1.x\n')).toBe(0);
    const small = '> - '.repeat(1000);
    const big = '> - '.repeat(2000);
    const t0 = performance.now();
    expect(nestingDepth(small)).toBe(2000);
    const t1 = performance.now();
    expect(nestingDepth(big)).toBe(4000);
    const t2 = performance.now();
    // Linear: twice the input costs about twice as much, far from four times.
    expect(t2 - t1).toBeLessThan(Math.max(20, (t1 - t0) * 3.5));
  });

  it('falls back to plain text if the parser throws on anything else', () => {
    const spy = vi.spyOn(marked, 'parse').mockImplementationOnce(() => {
      throw new RangeError('Maximum call stack size exceeded');
    });
    expect(renderMarkdown('**a**')).toBe('<p>**a**</p>');
    spy.mockRestore();
    expect(renderMarkdown('**a**')).toContain('<strong>a</strong>');
  });

  it('keeps only the tags and attributes an answer needs (RLM.9)', () => {
    const html = renderMarkdown(
      '<a id="replay-h" name="x">t</a> <p id="caption" name="n" class="c" hidden>p</p>\n\n<textarea>ta</textarea><select><option>o</option></select><details open><summary>s</summary>d</details>',
    );
    expect(html).not.toMatch(/\sid=|\sname=|\sclass=|\shidden|<textarea|<select|<option|<details|<summary/i);
    expect(html).toContain('ta');
    expect(html).toContain('d');
  });

  it('still renders what answers use: numbered lists, tables, code, quotes, strike-through', () => {
    const html = renderMarkdown(
      '3. three\n4. four\n\n| a | b |\n|:-:|---|\n| 1 | 2 |\n\n> quote\n\n~~old~~ `x`\n\n### Head\n\n---',
    );
    expect(html).toContain('<ol start="3">');
    expect(html).toMatch(/<th align="center">a<\/th>/);
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<del>old</del>');
    expect(html).toContain('<code>x</code>');
    expect(html).toContain('<h3>Head</h3>');
    expect(html).toContain('<hr>');
  });
});
