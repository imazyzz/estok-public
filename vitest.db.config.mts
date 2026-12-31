import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testes contra Postgres real (`pnpm test:db`); precisam de DATABASE_URL em .env.local e do banco no ar.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["src/**/*.db.test.ts"], fileParallelism: false, testTimeout: 20_000, setupFiles: ["./src/test/load-env.ts"] },
});
