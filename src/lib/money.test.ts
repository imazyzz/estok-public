import { describe, expect, it } from "vitest";
import { formatBRL, MAX_CENTS, parseBRL } from "./money";

describe("parseBRL", () => {
  it.each([
    ["0", 0], ["R$1,00", 100], ["12", 1200], ["12,5", 1250], ["1.234,56", 123456], ["R$ 1.234", 123400], ["0,07", 7], ["19,99", 1999],
  ])("converte %s em %d centavos", (input, cents) => expect(parseBRL(input)).toBe(cents));

  it.each(["", "abc", "-5", "1234.56", "1,234.56", "12,345", "1.23", "R$", "1.000.000,01", "001.000", "0001", ",50", "1,", "1.000,5.0"])("rejeita %j", (input) =>
    expect(parseBRL(input)).toBeNull());

  it("aceita o teto e evita erro de ponto flutuante", () => {
    expect(parseBRL("1.000.000,00")).toBe(MAX_CENTS);
    expect(parseBRL("0,29")).toBe(29); // 0.29 * 100 = 28.999… em float
    expect(parseBRL("1.005,10")).toBe(100510);
  });
});

describe("formatBRL", () => {
  it("formata em R$ pt-BR", () => {
    expect(formatBRL(123456).replace(/ /g, " ")).toBe("R$ 1.234,56");
    expect(formatBRL(7).replace(/ /g, " ")).toBe("R$ 0,07");
  });
});
