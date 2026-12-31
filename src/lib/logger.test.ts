import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

it("removes structured secrets while keeping useful context", async () => {
  vi.stubEnv("LOG_LEVEL", "info");
  const { createLogger } = await import("./logger");
  const lines: string[] = [];
  const log = createLogger({ write: (line) => { lines.push(line); } });
  log.info({
    token: "test-secret",
    DATABASE_URL: "postgresql://private-test-value",
    DATABASE_URL_UNPOOLED: "postgresql://direct-test-value",
    user: { password: "test-password", email: "nested@loja.test", id: "user-1" },
    req: { headers: { "set-cookie": "sid=test-req-cookie", authorization: "Bearer test-token", cookie: "session=test", "x-api-key": "test-api-key" } },
    passwordHash: "test-pw-hash",
    session: { tokenHash: "test-token-hash" },
    res: { headers: { "set-cookie": "sid=test-set-cookie" } },
    email: "dono@loja.test",
    requestId: "request-1",
  }, "Request completed");

  const output = lines.join("");
  expect(output).not.toContain("test-secret");
  expect(output).not.toContain("private-test-value");
  expect(output).not.toContain("direct-test-value");
  expect(output).not.toContain("test-api-key");
  expect(output).not.toContain("test-password");
  expect(output).not.toContain("test-token");
  expect(output).not.toContain("session=test");
  expect(output).not.toContain("@loja.test");
  for (const v of ["test-pw-hash", "test-token-hash", "test-set-cookie", "test-req-cookie"]) expect(output).not.toContain(v);
  expect(JSON.parse(output)).toMatchObject({ requestId: "request-1", user: { id: "user-1" } });
});
