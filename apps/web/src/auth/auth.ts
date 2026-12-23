import type { Db } from '@osada/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { parseCookies } from 'better-auth/cookies';
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALE_COOKIE_OPTIONS,
  LOCALES,
  resolveLocale,
} from '../i18n/locale';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password';
import type { RateLimit } from './rate-limit';
import { logSafely, toSafeError } from './safe-error';

const THIRTY_DAYS_IN_SECONDS = 60 * 60 * 24 * 30;

type AuthConfig = {
  db: Db;
  secret: string;
  /** Adres, pod którym gracz otwiera grę. Żądania z innych stron są odrzucane. */
  baseURL: string;
  rateLimit: RateLimit;
};

export function createAuth({ db, secret, baseURL, rateLimit }: AuthConfig) {
  const auth = betterAuth({
    secret,
    baseURL,
    // Bez transakcji przerwana rejestracja mogłaby zostawić konto bez hasła.
    database: drizzleAdapter(db, { provider: 'pg', transaction: true }),
    telemetry: { enabled: false },
    logger: { level: 'warn', log: logSafely },
    // Nieoczekiwane błędy łapie `handler` niżej; inaczej biblioteka wypisze je w całości.
    onAPIError: { throw: true },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    // Komponenty serwerowe nie mogą zapisać ciasteczka, więc sesja się nie przedłuża.
    session: { expiresIn: THIRTY_DAYS_IN_SECONDS, disableSessionRefresh: true },
    rateLimit: {
      enabled: true,
      storage: 'memory',
      ...rateLimit,
      // Bez własnych reguł te ścieżki dostają wbudowany limit 3 prób na 10 s.
      customRules: { '/sign-in/email': rateLimit, '/sign-up/email': rateLimit },
    },
    user: {
      additionalFields: {
        locale: {
          type: [...LOCALES],
          required: true,
          defaultValue: DEFAULT_LOCALE,
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (_user, context) => {
            const cookies = parseCookies(context?.headers?.get('cookie') ?? '');
            const acceptLanguage = context?.headers?.get('accept-language') ?? null;
            return { data: { locale: resolveLocale(cookies.get(LOCALE_COOKIE), acceptLanguage) } };
          },
        },
      },
    },
    hooks: {
      after: createAuthMiddleware(async (context) => {
        const { returned, internalAdapter } = context.context;
        // Przegrany wyścig dwóch rejestracji: adres zajął ktoś, kogo wcześniej nie było widać.
        if (
          returned instanceof APIError &&
          returned.body?.code === 'FAILED_TO_CREATE_USER' &&
          (await internalAdapter.findUserByEmail(String(context.body?.email).toLowerCase()))
        ) {
          throw new APIError('UNPROCESSABLE_ENTITY', {
            code: 'USER_ALREADY_EXISTS',
            message: 'User already exists',
          });
        }

        // Logowanie przywraca język zapisany na koncie.
        const locale = context.context.newSession?.user.locale;
        if (isLocale(locale)) context.setCookie(LOCALE_COOKIE, locale, LOCALE_COOKIE_OPTIONS);
      }),
    },
  });

  return {
    ...auth,
    handler: async (request: Request): Promise<Response> => {
      try {
        return await auth.handler(request);
      } catch (error) {
        console.error('[Better Auth]', toSafeError(error));
        return Response.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
      }
    },
  };
}
