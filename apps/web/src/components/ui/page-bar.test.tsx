// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PageBar } from './page-bar';

afterEach(cleanup);

describe('PageBar', () => {
  it.each([
    ['header', 'banner', 'contentinfo'],
    ['footer', 'contentinfo', 'banner'],
  ] as const)('jako %s jest punktem orientacyjnym %s z treścią', (as, landmark, other) => {
    render(
      <PageBar as={as}>
        <span>Osada</span>
        <button type="button">Dalej</button>
      </PageBar>,
    );
    const bar = within(screen.getByRole(landmark));
    expect(bar.getByText('Osada')).toBeDefined();
    expect(bar.getByRole('button', { name: 'Dalej' })).toBeDefined();
    expect(screen.queryByRole(other)).toBeNull();
  });
});
