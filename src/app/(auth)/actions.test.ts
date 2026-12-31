import { beforeEach, describe, expect, it, vi } from "vitest";
import { loginUser, registerUser } from "@/features/auth/service";
import { destroySession } from "@/features/auth/session";
import { logger } from "@/lib/logger";
import { loginAction, logoutAction, registerAction } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
vi.mock("@/features/auth/service", () => ({ loginUser: vi.fn(), registerUser: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ destroySession: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

const prev = { errors: {}, email: "" };
const form = (fields: Record<string, string | File>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

beforeEach(() => vi.clearAllMocks());

describe("loginAction", () => {
  it("login ok redireciona para /", async () => {
    vi.mocked(loginUser).mockResolvedValue({ ok: true });
    await expect(loginAction(prev, form({ email: "a@b.com", password: "segredo-123" }))).rejects.toThrow("REDIRECT:/");
  });

  it("falha devolve erros e e-mail, nunca a senha", async () => {
    vi.mocked(loginUser).mockResolvedValue({ ok: false, errors: { form: "E-mail ou senha incorretos." } });
    const state = await loginAction(prev, form({ email: "a@b.com", password: "segredo-123" }));
    expect(state).toEqual({ errors: { form: "E-mail ou senha incorretos." }, email: "a@b.com" });
    expect(JSON.stringify(state)).not.toContain("segredo-123");
  });

  it("senha que não é string vai como undefined", async () => {
    vi.mocked(loginUser).mockResolvedValue({ ok: false, errors: {} });
    await loginAction(prev, form({ email: "a@b.com", password: new File(["x"], "x.txt") }));
    expect(loginUser).toHaveBeenCalledWith({ email: "a@b.com", password: undefined });
  });

  it("exceção vira erro genérico e o log não tem senha nem e-mail", async () => {
    vi.mocked(loginUser).mockRejectedValue(Object.assign(new Error("boom a@b.com segredo-123"), { cause: { code: "08006" } }));
    const state = await loginAction(prev, form({ email: "a@b.com", password: "segredo-123" }));
    expect(state.errors.form).toBe("Não foi possível concluir. Tente de novo.");
    expect(state.email).toBe("a@b.com");
    expect(logger.error).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(vi.mocked(logger.error).mock.calls);
    expect(logged).toContain("08006");
    expect(logged).not.toContain("segredo-123");
    expect(logged).not.toContain("a@b.com");
  });
});

describe("registerAction", () => {
  it("confirmação diferente retorna erro e não cadastra", async () => {
    const state = await registerAction(prev, form({ email: "a@b.com", password: "segredo-1234", confirmPassword: "outra-senha-1" }));
    expect(state).toEqual({ errors: { confirmPassword: "As senhas não conferem." }, email: "a@b.com" });
    expect(registerUser).not.toHaveBeenCalled();
  });

  it("confirmação igual cadastra e redireciona", async () => {
    vi.mocked(registerUser).mockResolvedValue({ ok: true });
    await expect(registerAction(prev, form({ email: "a@b.com", password: "segredo-1234", confirmPassword: "segredo-1234" }))).rejects.toThrow("REDIRECT:/");
    expect(registerUser).toHaveBeenCalledWith({ email: "a@b.com", password: "segredo-1234" });
  });
});

describe("logoutAction", () => {
  it("destrói a sessão e vai para /login", async () => {
    await expect(logoutAction()).rejects.toThrow("REDIRECT:/login");
    expect(destroySession).toHaveBeenCalledTimes(1);
  });
});
