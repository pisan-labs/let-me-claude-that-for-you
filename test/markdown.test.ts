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

  it('opens links in a new tab without passing the opener or ranking', () => {
    const html = renderMarkdown('[docs](https://example.com)');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener nofollow ugc"');
    expect(html).toContain('target="_blank"');
  });
});
