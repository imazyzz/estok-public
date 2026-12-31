import "server-only";
import { cpfKeySchema, databaseUrlSchema, logLevelSchema, parseEnv } from "./env-schema";

export function getDatabaseUrl() {
  return parseEnv("DATABASE_URL", process.env.DATABASE_URL, databaseUrlSchema);
}

export function getLogLevel() {
  return parseEnv("LOG_LEVEL", process.env.LOG_LEVEL, logLevelSchema);
}

export function getCpfKey() {
  return Buffer.from(parseEnv("CPF_ENCRYPTION_KEY", process.env.CPF_ENCRYPTION_KEY, cpfKeySchema), "base64");
}
