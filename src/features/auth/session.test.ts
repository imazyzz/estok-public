import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { logger } from "@/lib/logger";
import { SESSION_COOKIE, SESSION_TTL_MS, createSession, destroySession, getCurrentUser, hashToken, requireUser } from "./session";

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T,>(fn: T) => fn }));
vi.mock("@/db", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

const jar = new Map<string, string>();
const deleted: string[] = [];
const setCalls: [string, string, Record<string, unknown>][] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    delete: (k: string) => deleted.push(k),
    set: (k: string, v: string, o: Record<string, unknown>) => setCalls.push([k, v, o]),
  }),
}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));

const deletes = vi.fn();
const inserts = vi.fn();
const wheres: unknown[] = [];
const selectWheres: unknown[] = [];
const offsets: number[] = [];
const orders: unknown[] = [];
let deleteError: Error | undefined;
function db(row?: { id: string; email: string; expiresAt: Date }, extras: { id: string }[] = []) {
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: (cond: unknown) => { selectWheres.push(cond); return chain; },
    orderBy: (o: unknown) => { orders.push(o); return chain; },
    limit: async () => (row ? [row] : []),
    offset: async (n: number) => { offsets.push(n); return extras; },
  };
  vi.mocked(getDb).mockReturnValue({
    select: () => chain,
    insert: () => ({ values: async (v: unknown) => inserts(v) }),
    delete: () => ({
      where: async (cond: unknown) => {
        wheres.push(cond);
        if (deleteError) throw deleteError;
        deletes(cond);
      },
    }),
  } as never);
}
const params = (cond: unknown) => new PgDialect().sqlToQuery(cond as never).params;

beforeEach(() => {
  jar.clear(); deleted.length = 0; setCalls.length = 0; wheres.length = 0; selectWheres.length = 0; offsets.length = 0; orders.length = 0;
  vi.mocked(logger.error).mockClear(); deletes.mockReset(); inserts.mockReset(); deleteError = undefined;
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
const sql = (cond: unknown) => new PgDialect().sqlToQuery(cond as never).sql;
const NOW = new Date("2026-03-01T12:00:00.000Z");

describe("sessão", () => {
  it("hashToken é determinístico e difere do token", () => {
    const h = hashToken("abc");
    expect(hashToken("abc")).toBe(h);
    expect(hashToken("abd")).not.toBe(h);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("abc");
  });

  it("createSession grava o hash no banco e o token no cookie", async () => {
    db();
    await createSession("u1");
    const [, token] = setCalls[0];
    const values = inserts.mock.calls[0][0];
    expect(values.userId).toBe("u1");
    expect(values.tokenHash).toBe(hashToken(token));
    expect(values.tokenHash).not.toBe(token);
  });

  it.each([["production", true], ["development", false]])("cookie em %s: secure=%s", async (env, secure) => {
    vi.stubEnv("NODE_ENV", env);
    db();
    vi.useFakeTimers({ now: NOW });
    await createSession("u1");
    const [name, , opts] = setCalls[0];
    expect(name).toBe(SESSION_COOKIE);
    expect(opts).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", secure });
    expect(SESSION_TTL_MS).toBe(7 * 24 * 60 * 60_000);
    expect(opts.expires).toEqual(new Date(NOW.getTime() + SESSION_TTL_MS));
  });

  it("createSession apaga expiradas e sessões além das 5 mais recentes", async () => {
    vi.useFakeTimers({ now: NOW });
    db(undefined, [{ id: "old1" }, { id: "old2" }]);
    await createSession("u1");
    expect(offsets).toEqual([5]);
    expect(sql(orders[0])).toMatch(/"created_at" desc/); // mais recentes ficam; o offset pega as antigas
    expect(sql(wheres[0])).toContain('"expires_at" <'); // expiradas, não as válidas
    expect(params(wheres[0])).toEqual([NOW.toISOString()]);
    expect(params(selectWheres[0])).toEqual(["u1"]);
    expect(deletes).toHaveBeenCalledTimes(2);
    expect(params(wheres[1])).toEqual(["old1", "old2"]);
  });

  it("createSession sem excedentes só limpa expiradas", async () => {
    db();
    await createSession("u1");
    expect(deletes).toHaveBeenCalledTimes(1);
  });

  it("sem cookie não há usuário nem consulta ao banco", async () => {
    db();
    expect(await getCurrentUser()).toBeNull();
    expect(getDb).not.toHaveBeenCalled();
  });

  it("cookie com token desconhecido não autentica", async () => {
    jar.set(SESSION_COOKIE, "token");
    db();
    expect(await getCurrentUser()).toBeNull();
    expect(params(selectWheres[0])).toEqual([hashToken("token")]); // consulta pelo hash, nunca pelo token cru
  });

  it("sessão válida devolve só id e e-mail", async () => {
    jar.set(SESSION_COOKIE, "token");
    db({ id: "u1", email: "a@b.com", expiresAt: new Date(Date.now() + 60_000) });
    expect(await getCurrentUser()).toEqual({ id: "u1", email: "a@b.com" });
    expect(deletes).not.toHaveBeenCalled();
  });

  it("sessão válida até 1 ms antes do vencimento", async () => {
    vi.useFakeTimers({ now: NOW });
    jar.set(SESSION_COOKIE, "token");
    db({ id: "u1", email: "a@b.com", expiresAt: new Date(NOW.getTime() + 1) });
    expect(await getCurrentUser()).toEqual({ id: "u1", email: "a@b.com" });
    expect(deletes).not.toHaveBeenCalled();
  });

  it.each([0, 1])("sessão expirada (há %i ms) é recusada e apagada do banco", async (ago) => {
    vi.useFakeTimers({ now: NOW });
    jar.set(SESSION_COOKIE, "token");
    db({ id: "u1", email: "a@b.com", expiresAt: new Date(NOW.getTime() - ago) });
    expect(await getCurrentUser()).toBeNull();
    expect(deletes).toHaveBeenCalledTimes(1);
    expect(params(wheres[0])).toEqual([hashToken("token")]);
  });

  it("requireUser redireciona ao login sem sessão", async () => {
    db();
    await expect(requireUser()).rejects.toThrow("REDIRECT:/login");
  });

  it("requireUser devolve o usuário quando há sessão", async () => {
    jar.set(SESSION_COOKIE, "token");
    db({ id: "u1", email: "a@b.com", expiresAt: new Date(Date.now() + 60_000) });
    expect(await requireUser()).toEqual({ id: "u1", email: "a@b.com" });
  });

  it("logout apaga no banco pelo hash do cookie e remove o cookie", async () => {
    jar.set(SESSION_COOKIE, "token");
    db();
    await destroySession();
    expect(deletes).toHaveBeenCalledTimes(1);
    expect(params(wheres[0])).toEqual([hashToken("token")]);
    expect(deleted).toEqual([SESSION_COOKIE]);
  });

  it("logout sem cookie não toca no banco", async () => {
    db();
    await destroySession();
    expect(getDb).not.toHaveBeenCalled();
  });

  it("falha no banco no logout apaga o cookie, registra e não lança", async () => {
    jar.set(SESSION_COOKIE, "token");
    deleteError = new Error("db down");
    db();
    await expect(destroySession()).resolves.toBeUndefined();
    expect(deleted).toEqual([SESSION_COOKIE]);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it("falha ao aparar sessões não derruba o login: cookie já foi gravado", async () => {
    deleteError = new Error("db down");
    db();
    await expect(createSession("u1")).resolves.toBeUndefined();
    expect(setCalls).toHaveLength(1);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
