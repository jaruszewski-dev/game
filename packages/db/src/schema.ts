import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Sale } from './farm';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

// Tabele user, session, account i verification mają kształt narzucony przez Better Auth.

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  locale: text('locale', { enum: ['pl', 'en'] })
    .notNull()
    .default('en'),
  // Wygląd postaci, zapisywany raz przez grę; `null` oznacza konto przed kreatorem.
  // Nie dodawaj go do `additionalFields`: Better Auth pozwoliłby go wtedy zmieniać.
  appearance: jsonb('appearance'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const ownerId = () =>
  text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    userId: ownerId(),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index('session_user_id_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    userId: ownerId(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    // Skrót hasła, nigdy jawny tekst.
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index('account_user_id_idx').on(table.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
);

export const farm = pgTable('farm', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Jedna farma na użytkownika.
  userId: ownerId().unique(),
  revision: integer('revision').notNull().default(0),
  schemaVersion: integer('schema_version').notNull(),
  state: jsonb('state').notNull(),
  updatedAt: updatedAt(),
});

export const commandLog = pgTable(
  'command_log',
  {
    farmId: uuid('farm_id')
      .notNull()
      .references(() => farm.id, { onDelete: 'cascade' }),
    commandId: uuid('command_id').notNull(),
    payload: jsonb('payload').notNull(),
    // Wynik sprzedaży, żeby powtórzone żądanie dostało te same monety; `null` dla innych komend.
    result: jsonb('result').$type<Sale>(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.farmId, table.commandId] })],
);
