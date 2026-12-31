import { beforeEach, describe, expect, it, vi } from "vitest";

// Estado em memória: cada teste carrega o módulo do zero.
let rl: typeof import("./rate-limit");
beforeEach(async () => {
  vi.resetModules();
  rl = await import("./rate-limit");
});

describe("rate-limit", () => {
  it("permite 5 tentativas, trava a 6ª e libera depois da janela", () => {
    for (let i = 0; i < 5; i++) expect(rl.tryConsume("a@x.com", 1_000)).toBe(true);
    expect(rl.isLimited("a@x.com", 1_000)).toBe(true);
    expect(rl.tryConsume("a@x.com", 1_000)).toBe(false);
    expect(rl.tryConsume("a@x.com", 1_000 + 15 * 60_000 - 1)).toBe(false); // 1 ms antes do fim da janela
    expect(rl.tryConsume("a@x.com", 1_000 + 15 * 60_000)).toBe(true);
  });

  it("999 chaves ativas: ainda cabe uma nova (limite é 1000)", () => {
    for (let i = 0; i < 999; i++) rl.tryConsume(`k${i}`, 0);
    expect(rl.tryConsume("nova", 0)).toBe(true);
    expect(rl.tryConsume("outra", 0)).toBe(false);
  });

  it("não mistura chaves e limpa no sucesso", () => {
    for (let i = 0; i < 5; i++) rl.tryConsume("b@x.com", 0);
    expect(rl.isLimited("c@x.com", 0)).toBe(false);
    rl.clearFailures("b@x.com");
    expect(rl.tryConsume("b@x.com", 0)).toBe(true);
  });

  it("cheio de chaves ativas: chave nova é recusada e a existente não é expulsa", () => {
    for (let i = 0; i < 4; i++) rl.tryConsume("dono", 0);
    for (let i = 0; i < 999; i++) rl.tryConsume(`k${i}`, 0);
    expect(rl.tryConsume("nova", 0)).toBe(false);
    expect(rl.tryConsume("dono", 0)).toBe(true); // 5ª
    expect(rl.tryConsume("dono", 0)).toBe(false); // contador preservado
  });

  it("cheio de chaves limitadas: chave nova é rejeitada e nada é expulso", () => {
    for (let i = 0; i < 1_000; i++) for (let j = 0; j < 5; j++) rl.tryConsume(`k${i}`, 0);
    expect(rl.tryConsume("nova", 0)).toBe(false);
    expect(rl.isLimited("k0", 0)).toBe(true);
    expect(rl.isLimited("k999", 0)).toBe(true);
  });

  it("cheio: expiradas liberam espaço", () => {
    for (let i = 0; i < 1_000; i++) for (let j = 0; j < 5; j++) rl.tryConsume(`k${i}`, 0);
    expect(rl.tryConsume("nova", 15 * 60_000)).toBe(true);
  });
});
