import "server-only";
import pino, { type DestinationStream } from "pino";
import { getLogLevel } from "./env";

export function createLogger(destination?: DestinationStream) {
  const options = {
    level: getLogLevel(),
    redact: {
      paths: [
        "password", "token", "secret", "authorization", "cookie", "DATABASE_URL", "DATABASE_URL_UNPOOLED", "databaseUrl", "passwordHash", "tokenHash", "set-cookie", "email",
        "*.password", "*.token", "*.secret", "*.authorization", "*.cookie", "*.passwordHash", "*.tokenHash", "*.set-cookie", "*.email",
        "req.headers.authorization", "req.headers.cookie", 'req.headers["x-api-key"]', 'req.headers["set-cookie"]', 'res.headers["set-cookie"]',
      ],
      remove: true,
    },
  };
  return destination ? pino(options, destination) : pino(options);
}

export const logger = createLogger();
