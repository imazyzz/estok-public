import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "./schema";

describe("registerSchema", () => {
  it("normaliza o e-mail", () => {
    const r = registerSchema.parse({ email: "  Ana@Exemplo.COM ", password: "uma-senha-longa" });
    expect(r.email).toBe("ana@exemplo.com");
  });

  it.each([["sem-arroba"], [""], ["a@b"], [`${"a".repeat(250)}@x.com`]])("rejeita e-mail %j", (email) => {
    expect(registerSchema.safeParse({ email, password: "uma-senha-longa" }).success).toBe(false);
  });

  it("exige senha de 10 a 128 caracteres", () => {
    const email = "a@b.com";
    expect(registerSchema.safeParse({ email, password: "curta" }).error?.issues[0].message).toContain("10");
    expect(registerSchema.safeParse({ email, password: "x".repeat(129) }).success).toBe(false);
    expect(registerSchema.safeParse({ email, password: "x".repeat(10) }).success).toBe(true);
    expect(registerSchema.safeParse({ email, password: "x".repeat(9) }).success).toBe(false);
    expect(registerSchema.safeParse({ email, password: "x".repeat(128) }).success).toBe(true);
    expect(registerSchema.safeParse({ email }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("não aplica regra de tamanho mínimo da senha", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
  });

  it("limita a senha a 128 sem revelar a regra", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "x".repeat(128) }).success).toBe(true);
    const r = loginSchema.safeParse({ email: "a@b.com", password: "x".repeat(129) });
    expect(r.error?.issues[0].message).toBe("E-mail ou senha incorretos.");
  });

  it("normaliza o e-mail como no cadastro", () => {
    expect(loginSchema.parse({ email: "  A@B.COM ", password: "x" }).email).toBe("a@b.com");
  });
});
