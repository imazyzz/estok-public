import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { logger } from "@/lib/logger";
import { hashPassword, verifyPassword } from "./password";
import { loginUser, registerUser } from "./service";
import { createSession } from "./session";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/db", () => ({ getDb: vi.fn() }));
vi.mock("./password", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./password")>();
  return { ...actual, verifyPassword: vi.fn(actual.verifyPassword) };
});
vi.mock("./session", () => ({ createSession: vi.fn() }));

const insert = vi.fn();
const inserted = vi.fn();
function db(existing: { id: string; passwordHash: string } | undefined, insertError?: unknown) {
  const chain = { from: () => chain, where: () => chain, limit: async () => (existing ? [existing] : []) };
  insert.mockImplementation(() => ({ values: (v: unknown) => { inserted(v); return { returning: async () => { if (insertError) throw insertError; return [{ id: "u1" }]; } }; } }));
  vi.mocked(getDb).mockReturnValue({ select: () => chain, insert } as never);
}

const valid = { email: "dono@loja.com", password: "senha-bem-longa" };

beforeEach(() => { insert.mockReset(); inserted.mockReset(); vi.mocked(logger.error).mockReset(); vi.mocked(verifyPassword).mockClear(); vi.mocked(createSession).mockReset(); });

describe("registerUser", () => {
  it("cria o primeiro usuário e abre a sessão", async () => {
    db(undefined);
    expect(await registerUser(valid)).toEqual({ ok: true });
    expect(createSession).toHaveBeenCalledWith("u1");
  });

  it("bloqueia o cadastro quando já existe usuário", async () => {
    db({ id: "u0", passwordHash: "x" });
    const result = await registerUser({ email: "outro@loja.com", password: "senha-bem-longa" });
    expect(result).toMatchObject({ ok: false, errors: { form: expect.stringContaining("indisponível") } });
    expect(insert).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("bloqueia cadastro simultâneo (UNIQUE 23505)", async () => {
    db(undefined, Object.assign(new Error("x"), { cause: { code: "23505" } }));
    expect(await registerUser(valid)).toMatchObject({ ok: false, errors: { form: expect.any(String) } });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("grava e-mail em minúsculas e hash diferente da senha", async () => {
    db(undefined);
    await registerUser({ email: "  Dono@Loja.COM ", password: valid.password });
    const values = inserted.mock.calls[0][0];
    expect(values.email).toBe("dono@loja.com");
    expect(values.passwordHash).not.toBe(valid.password);
    expect(values.passwordHash).toMatch(/^scrypt\$/);
  });

  it("falha ao abrir a sessão: avisa para usar o login e loga sem dados sensíveis", async () => {
    db(undefined);
    vi.mocked(createSession).mockRejectedValueOnce(Object.assign(new Error("boom"), { code: "XX" }));
    expect(await registerUser(valid)).toEqual({ ok: false, errors: { form: "Conta criada, mas não foi possível entrar. Use o login." } });
    expect(logger.error).toHaveBeenCalledWith({ code: "XX" }, expect.any(String));
  });

  it("relança e loga erro que não é 23505", async () => {
    const error = Object.assign(new Error("x"), { cause: { code: "08006" } });
    db(undefined, error);
    await expect(registerUser(valid)).rejects.toBe(error);
    expect(logger.error).toHaveBeenCalledWith({ code: "08006" }, expect.any(String));
  });

  it("valida a entrada sem tocar no banco", async () => {
    expect(await registerUser({ email: "x", password: "curta" })).toMatchObject({ ok: false, errors: { email: expect.any(String), password: expect.any(String) } });
    expect(getDb).not.toHaveBeenCalled();
  });
});

describe("loginUser", () => {
  it("entra com credenciais corretas", async () => {
    db({ id: "u1", passwordHash: await hashPassword(valid.password) });
    expect(await loginUser(valid)).toEqual({ ok: true });
    expect(createSession).toHaveBeenCalledWith("u1");
  });

  it("dá o mesmo erro para senha errada e e-mail inexistente", async () => {
    db({ id: "u1", passwordHash: await hashPassword(valid.password) });
    const wrongPassword = await loginUser({ ...valid, password: "senha-errada-123" });
    db(undefined);
    const unknownEmail = await loginUser({ email: "naoexiste@loja.com", password: "qualquer" });
    expect(wrongPassword).toEqual(unknownEmail);
    expect(verifyPassword).toHaveBeenCalledTimes(2); // e-mail inexistente também gasta um scrypt
    expect(wrongPassword).toEqual({ ok: false, errors: { form: "E-mail ou senha incorretos." } });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("limita tentativas repetidas, inclusive com a senha certa", async () => {
    db({ id: "u1", passwordHash: await hashPassword(valid.password) });
    const email = "limite@loja.com";
    for (let i = 0; i < 5; i++) await loginUser({ email, password: "errada-errada" });
    const blocked = await loginUser({ email, password: valid.password });
    expect(blocked).toMatchObject({ ok: false, errors: { form: expect.stringContaining("Muitas tentativas") } });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("requisições paralelas com senha errada não passam de 5 verificações", async () => {
    db({ id: "u1", passwordHash: await hashPassword(valid.password) });
    const email = "paralelo@loja.com";
    const results = await Promise.all(Array.from({ length: 20 }, () => loginUser({ email, password: "errada-errada" })));
    expect(vi.mocked(verifyPassword)).toHaveBeenCalledTimes(5);
    expect(results.filter((r) => !r.ok && r.errors.form.includes("Muitas tentativas"))).toHaveLength(15);
  });

  it("sucesso limpa o contador", async () => {
    db({ id: "u1", passwordHash: await hashPassword(valid.password) });
    const email = "limpa@loja.com";
    for (let i = 0; i < 4; i++) await loginUser({ email, password: "errada-errada" });
    expect(await loginUser({ email, password: valid.password })).toEqual({ ok: true });
    for (let i = 0; i < 4; i++) await loginUser({ email, password: "errada-errada" });
    expect(await loginUser({ email, password: valid.password })).toEqual({ ok: true });
  });

  it("e-mail com caixa/espaços diferentes usa a mesma chave do limite", async () => {
    db({ id: "u1", passwordHash: await hashPassword(valid.password) });
    const variants = ["Caixa@Loja.com", " caixa@loja.com ", "CAIXA@LOJA.COM", "caixa@loja.com", "Caixa@loja.com"];
    for (const email of variants) await loginUser({ email, password: "errada-errada" });
    expect(await loginUser({ email: "caixa@loja.com", password: valid.password })).toMatchObject({
      ok: false,
      errors: { form: expect.stringContaining("Muitas tentativas") },
    });
  });
});

describe("loginUser com falha no hash descartável", () => {
  it("falha de hash do e-mail inexistente não vira erro diferente nem fica em cache", async () => {
    vi.resetModules();
    const hashPassword = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue("scrypt$x");
    vi.doMock("./password", () => ({ hashPassword, verifyPassword: vi.fn(async () => false) }));
    const fresh = await import("./service");
    const { getDb: freshGetDb } = await import("@/db");
    const chain = { from: () => chain, where: () => chain, limit: async () => [] };
    vi.mocked(freshGetDb).mockReturnValue({ select: () => chain } as never);
    const first = await fresh.loginUser({ email: "fantasma1@loja.com", password: "qualquer-coisa" });
    expect(first).toEqual({ ok: false, errors: { form: "E-mail ou senha incorretos." } });
    expect(await fresh.loginUser({ email: "fantasma2@loja.com", password: "qualquer-coisa" })).toEqual(first);
    expect(hashPassword).toHaveBeenCalledTimes(2); // a falha não ficou em cache
    vi.doUnmock("./password");
  });
});
