// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LoadingMessage } from './loading-message';

afterEach(cleanup);

describe('LoadingMessage', () => {
  it('jest ogłaszany jako stan, a nie błąd, i zawiera tylko podany tekst', () => {
    render(<LoadingMessage>Wczytywanie farmy</LoadingMessage>);
    expect(screen.getByRole('status').textContent).toBe('Wczytywanie farmy');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
