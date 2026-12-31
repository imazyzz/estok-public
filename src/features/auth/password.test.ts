import { describe, expect, it, vi } from "vitest";
import { hashPassword, verifyPassword } from "./password";

vi.mock("server-only", () => ({}));

const scryptStats = vi.hoisted(() => ({ calls: 0, inFlight: 0, max: 0 }));
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  const scrypt = ((...args: unknown[]) => {
    const callback = args.pop() as (...a: unknown[]) => void;
    scryptStats.calls++;
    scryptStats.max = Math.max(scryptStats.max, ++scryptStats.inFlight);
    (actual.scrypt as (...a: unknown[]) => void)(...args, (...result: unknown[]) => {
      scryptStats.inFlight--;
      callback(...result);
    });
  }) as typeof actual.scrypt;
  return { ...actual, default: { ...actual, scrypt }, scrypt };
});

describe("password", () => {
  it("verifica a senha certa e recusa a errada", async () => {
    const hash = await hashPassword("senha-correta-123");
    expect(hash).toMatch(/^scrypt\$32768\$8\$3\$/);
    expect(hash).not.toContain("senha-correta-123");
    expect(await verifyPassword("senha-correta-123", hash)).toBe(true);
    expect(await verifyPassword("senha-errada-123", hash)).toBe(false);
  });

  it("usa sal próprio por hash", async () => {
    expect(await hashPassword("mesma-senha-123")).not.toBe(await hashPassword("mesma-senha-123"));
  });

  it.each(["", "texto", "bcrypt$1$2$3$a$b", "scrypt$x$y$z$AA==$AA=="])("recusa hash malformado %j sem lançar", async (stored) => {
    expect(await verifyPassword("qualquer", stored)).toBe(false);
  });

  it("nunca roda mais de 2 scrypt ao mesmo tempo", async () => {
    scryptStats.max = 0;
    const hashes = await Promise.all(Array.from({ length: 6 }, (_, i) => hashPassword(`senha-${i}-concorrente`)));
    expect(hashes).toHaveLength(6);
    expect(scryptStats.max).toBe(2);
    expect(scryptStats.inFlight).toBe(0);
  });

  it.each([
    ["N acima do teto", "scrypt$262144$8$3"],
    ["N que não é potência de 2", "scrypt$3000$8$3"],
    ["r acima do teto", "scrypt$16384$9$3"],
    ["p acima do teto", "scrypt$16384$8$5"],
    ["p zero", "scrypt$16384$8$0"],
  ])("recusa parâmetros fora do teto (%s) sem derivar", async (_nome, prefix) => {
    const calls = scryptStats.calls;
    expect(await verifyPassword("qualquer", `${prefix}$AAAA$AAAA`)).toBe(false);
    expect(scryptStats.calls).toBe(calls);
  });
});
