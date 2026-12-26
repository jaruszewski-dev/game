// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../../messages';
import { HeaderActions } from './header-actions';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(locale: 'pl' | 'en', loggedIn: boolean) {
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
      <HeaderActions loggedIn={loggedIn} />
    </NextIntlClientProvider>,
  );
}

/** Linki i przyciski w kolejności na stronie, czyli też w kolejności klawisza Tab. */
const controls = () =>
  [...document.querySelectorAll('a, button')].map((element) => [
    element.textContent,
    element.getAttribute('href'),
  ]);

describe.each([
  {
    locale: 'pl',
    logIn: 'Zaloguj się',
    register: 'Załóż konto',
    enter: 'Wejdź do gry',
    logOut: 'Wyloguj się',
    rateLimited: 'Za dużo prób. Ogrzej ręce i spróbuj za chwilę.',
  },
  {
    locale: 'en',
    logIn: 'Log in',
    register: 'Create account',
    enter: messages.en.game.enter,
    logOut: 'Log out',
    rateLimited: 'Too many attempts. Warm your hands and try again in a moment.',
  },
] as const)('HeaderActions ($locale)', ({ locale, ...text }) => {
  it('gość widzi logowanie, potem rejestrację', () => {
    show(locale, false);
    expect(controls()).toEqual([
      [text.logIn, '/login'],
      [text.register, '/register'],
    ]);
  });

  it('zalogowany gracz widzi wejście do gry, potem wylogowanie', () => {
    show(locale, true);
    expect(controls()).toEqual([
      [text.enter, '/game'],
      [text.logOut, null],
    ]);
  });

  it('błąd wylogowania jest poza formularzem i znika przy ponownej próbie', async () => {
    let answerSecondTry = (_response: Response) => {};
    const secondTry = new Promise<Response>((resolve) => {
      answerSecondTry = resolve;
    });
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 429 }))
      .mockReturnValueOnce(secondTry);
    vi.stubGlobal('fetch', request);
    show(locale, true);
    expect(screen.queryByRole('alert')).toBeNull();
    const logOut = screen.getByRole<HTMLButtonElement>('button', { name: text.logOut });

    fireEvent.click(logOut);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(text.rateLimited);
    expect(alert.closest('form')).toBeNull();
    expect(request.mock.calls[0]?.[0]).toBe('/api/auth/sign-out');

    await waitFor(() => expect(logOut.disabled).toBe(false));
    fireEvent.click(logOut);
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    // Druga próba jeszcze trwa, a błędu z pierwszej już nie ma.
    expect(screen.queryByRole('alert')).toBeNull();

    // Niedokończona akcja zablokowałaby Reactowi akcje w kolejnych testach.
    answerSecondTry(new Response('{}', { status: 429 }));
    expect((await screen.findByRole('alert')).textContent).toContain(text.rateLimited);
    await waitFor(() => expect(logOut.disabled).toBe(false));
  });
});
