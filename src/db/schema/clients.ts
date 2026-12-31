import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Dados mínimos (LGPD). Telefone: só dígitos nacionais (DDD + número). O CPF nunca é gravado em claro:
// `cpf_encrypted` (AES-256-GCM) para exibir mascarado e `cpf_hash` (HMAC) para a unicidade; ambos nulos sem CPF.
export const clients = pgTable(
  "clients",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    phone: text().notNull(),
    cpfEncrypted: text("cpf_encrypted"),
    cpfHash: text("cpf_hash").unique("clients_cpf_hash_unique"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("clients_phone_digits", sql`${t.phone} ~ '^[0-9]{10,11}$'`),
    check("clients_cpf_pair", sql`(${t.cpfEncrypted} is null) = (${t.cpfHash} is null)`),
    check("clients_cpf_hash_hex", sql`${t.cpfHash} is null or ${t.cpfHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
