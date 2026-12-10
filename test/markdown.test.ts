// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/lib/markdown';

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

  it('keeps any text an answer puts in the address as text, not markup', () => {
    const html = renderMarkdown('[x](https://evil.example/"><b>y</b>)');
    const box = document.createElement('div');
    box.innerHTML = html;
    expect(box.querySelector('a, b')).toBeNull();
  });
});
