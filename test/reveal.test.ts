// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { revealer } from '../src/lib/reveal';

function box(html: string): HTMLElement {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
}

describe('revealer', () => {
  it('shows a share of the text and hides elements with nothing to show yet', () => {
    const root = box('<p>Hello <strong>world</strong></p><ul><li>one</li><li>two</li></ul><hr>');
    const r = revealer(root);
    expect(r.total).toBe('Hello worldonetwo'.length);
    r.show(0);
    expect(root.textContent).toBe('');
    expect(root.querySelector('p')!.hidden).toBe(true);
    r.show(8 / r.total);
    expect(root.textContent).toBe('Hello wo');
    expect(root.querySelector('p')!.hidden).toBe(false);
    expect(root.querySelector('ul')!.hidden).toBe(true);
    r.show(14 / r.total);
    expect(root.textContent).toBe('Hello worldone');
    expect(root.querySelectorAll('li')[1].hidden).toBe(true);
    r.show(14 / r.total); // the same share again changes nothing
    expect(root.textContent).toBe('Hello worldone');
    r.show(1);
    expect(root.innerHTML).toBe('<p>Hello <strong>world</strong></p><ul><li>one</li><li>two</li></ul><hr>');
  });

  it('never splits an emoji between frames', () => {
    const root = box('<p>a😀b</p>');
    const r = revealer(root);
    r.show(2 / r.total); // would cut inside the surrogate pair
    expect(root.textContent).toBe('a');
    r.show(3 / r.total);
    expect(root.textContent).toBe('a😀');
  });

  it('copes with no text at all', () => {
    const root = box('<hr>');
    const r = revealer(root);
    r.show(0.5);
    expect(root.querySelector('hr')!.hidden).toBe(true);
    r.show(1);
    expect(root.querySelector('hr')!.hidden).toBe(false);
  });
});
