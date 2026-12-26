// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { BrandLink } from './brand-link';

afterEach(cleanup);

it('BrandLink jest linkiem z nazwą z treści i podanym adresem', () => {
  render(<BrandLink href="#top">Osada</BrandLink>);
  expect(screen.getByRole('link', { name: 'Osada' }).getAttribute('href')).toBe('#top');
});
