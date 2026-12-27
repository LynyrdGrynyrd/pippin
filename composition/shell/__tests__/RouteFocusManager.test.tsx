import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { RouteFocusManager } from '../RouteFocusManager';

const route = vi.hoisted(() => ({ pathname: '/pipeline' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));

// A fresh element each call: rerendering the same element object skips the render.
const page = () => (
  <>
    <RouteFocusManager />
    <h1>Project</h1>
    <button type="button">Elsewhere</button>
  </>
);

describe('RouteFocusManager', () => {
  afterEach(() => {
    route.pathname = '/pipeline';
    vi.restoreAllMocks();
  });

  it('focuses the h1 after a route change, focusable until focus leaves it', () => {
    const { rerender } = render(page());
    route.pathname = '/pipeline/proj-1';
    rerender(page());

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveFocus();
    expect(h1).toHaveAttribute('tabindex', '-1');

    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    expect(h1).not.toHaveAttribute('tabindex');
  });

  it.each(['#idea-card-1', '?edit=name'])('keeps focus on the requested destination for %s', (destination) => {
    const { rerender } = render(page());
    const previous = location.href;
    onTestFinished(() => window.history.replaceState(null, '', previous));
    screen.getByRole('button').focus();
    route.pathname = '/ideas';
    window.history.replaceState(null, '', route.pathname + destination);
    rerender(page());
    expect(screen.getByRole('button')).toHaveFocus();
  });

  it('leaves no tabindex on an h1 that does not take focus', () => {
    const { rerender } = render(page());
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});
    route.pathname = '/pipeline/proj-1';
    rerender(page());

    expect(screen.getByRole('heading', { level: 1 })).not.toHaveAttribute('tabindex');
  });
});
