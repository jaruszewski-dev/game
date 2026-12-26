// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExceptLanding } from './except-landing';

const route = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.path }));

afterEach(cleanup);

const page = () => (
  <ExceptLanding>
    <p>Przełącznik</p>
  </ExceptLanding>
);

describe('ExceptLanding', () => {
  it('na stronie głównej nic nie pokazuje', () => {
    route.path = '/';
    const { container } = render(page());
    expect(container.childNodes).toHaveLength(0);
  });

  it.each(['/login', '/register', '/game', '/nie-ma-takiej-strony'])(
    'na %s pokazuje treść',
    (path) => {
      route.path = path;
      render(page());
      expect(screen.getByText('Przełącznik')).toBeDefined();
    },
  );

  it('nadąża za przejściem między stronami', () => {
    route.path = '/';
    const { rerender } = render(page());
    route.path = '/login';
    rerender(page());
    expect(screen.queryByText('Przełącznik')).not.toBeNull();
    route.path = '/';
    rerender(page());
    expect(screen.queryByText('Przełącznik')).toBeNull();
  });
});
