import { integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const farm = pgTable('farm', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Identyfikator z Better Auth; jedna farma na użytkownika.
  userId: text('user_id').notNull().unique(),
  revision: integer('revision').notNull().default(0),
  schemaVersion: integer('schema_version').notNull(),
  state: jsonb('state').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const commandLog = pgTable(
  'command_log',
  {
    farmId: uuid('farm_id')
      .notNull()
      .references(() => farm.id, { onDelete: 'cascade' }),
    commandId: uuid('command_id').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.farmId, table.commandId] })],
);
