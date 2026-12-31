import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cpfHash, decryptCpf, encryptCpf } from "./cpf-crypto";

vi.mock("server-only", () => ({}));
const key = (byte: number) => Buffer.alloc(32, byte).toString("base64");
beforeEach(() => vi.stubEnv("CPF_ENCRYPTION_KEY", key(1)));
afterEach(() => vi.unstubAllEnvs());

describe("cpf-crypto", () => {
  it("cifra e decifra; o texto cifrado não contém o CPF e muda a cada chamada", () => {
    const a = encryptCpf("52998224725");
    expect(decryptCpf(a)).toBe("52998224725");
    expect(a).not.toContain("52998224725");
    expect(encryptCpf("52998224725")).not.toBe(a);
  });

  it("adulteração ou outra chave falham", () => {
    const a = encryptCpf("52998224725");
    const [v, iv, tag, body] = a.split(".");
    const flip = (x: string) => (x[0] === "A" ? "B" : "A") + x.slice(1);
    expect(() => decryptCpf([v, iv, tag, flip(body)].join("."))).toThrow();
    expect(() => decryptCpf([v, flip(iv), tag, body].join("."))).toThrow();
    expect(() => decryptCpf([v, iv, flip(tag), body].join("."))).toThrow();
    expect(() => decryptCpf([v, iv, tag.slice(0, 6), body].join("."))).toThrow("Unsupported");
    expect(() => decryptCpf("v2.a.b.c")).toThrow("Unsupported");
    vi.stubEnv("CPF_ENCRYPTION_KEY", key(2));
    expect(() => decryptCpf(a)).toThrow();
  });

  it("hash é estável, hex de 64 e depende da chave", () => {
    const h = cpfHash("52998224725");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(cpfHash("52998224725")).toBe(h);
    expect(cpfHash("11144477735")).not.toBe(h);
    vi.stubEnv("CPF_ENCRYPTION_KEY", key(2));
    expect(cpfHash("52998224725")).not.toBe(h);
  });

  it("chave ausente ou de tamanho errado falha citando só a variável", () => {
    vi.stubEnv("CPF_ENCRYPTION_KEY", "curta");
    expect(() => encryptCpf("52998224725")).toThrow("CPF_ENCRYPTION_KEY");
    vi.stubEnv("CPF_ENCRYPTION_KEY", undefined);
    expect(() => cpfHash("52998224725")).toThrow("CPF_ENCRYPTION_KEY");
  });
});
