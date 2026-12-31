import { boolean, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Um usuário por conta no MVP: `singleton` fixo em true + UNIQUE impede um segundo cadastro, mesmo concorrente.
export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Normalizado (minúsculas, sem espaços) antes de gravar.
    email: text().notNull().unique("users_email_unique"),
    passwordHash: text("password_hash").notNull(),
    singleton: boolean().notNull().default(true).unique("users_singleton_unique"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("users_singleton_true", sql`${t.singleton}`)],
);

// O token vive só no cookie; aqui fica o SHA-256 dele.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique("sessions_token_hash_unique"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);
