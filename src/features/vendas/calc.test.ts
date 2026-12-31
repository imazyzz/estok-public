import { describe, expect, it } from "vitest";
import { feeCents, lineCostCents, formatFeeBps, netCents, parseFeeBps, saleTotalCents, sumCents, warrantyEndsOn } from "./calc";

describe("totais da venda", () => {
  it("soma centavos inteiros sem erro de ponto flutuante", () => {
    expect(sumCents([10, 20])).toBe(30);
    expect(sumCents([])).toBe(0);
    expect(saleTotalCents([199_99, 1], 0)).toBe(200_00);
  });

  it("abate o desconto do subtotal", () => {
    expect(saleTotalCents([300_000, 150_000], 25_050)).toBe(424_950);
  });
});

describe("fim da garantia", () => {
  it("soma dias dentro do mês e vira mês e ano", () => {
    expect(warrantyEndsOn("2026-03-10", 20)).toBe("2026-03-30");
    expect(warrantyEndsOn("2026-01-31", 1)).toBe("2026-02-01");
    expect(warrantyEndsOn("2026-12-15", 30)).toBe("2027-01-14");
    expect(warrantyEndsOn("2026-11-30", 90)).toBe("2027-02-28");
  });

  it("respeita ano bissexto", () => {
    expect(warrantyEndsOn("2028-02-28", 1)).toBe("2028-02-29");
    expect(warrantyEndsOn("2026-02-28", 1)).toBe("2026-03-01");
    expect(warrantyEndsOn("2100-02-28", 1)).toBe("2100-03-01");
    expect(warrantyEndsOn("2000-02-28", 2)).toBe("2000-03-01");
  });

  it("garantia 0 termina na data da venda; máximo de 1825 dias cruza anos", () => {
    expect(warrantyEndsOn("2026-10-17", 0)).toBe("2026-10-17");
    expect(warrantyEndsOn("2026-01-01", 1825)).toBe("2030-12-31");
  });
});

describe("taxa de cartão", () => {
  it("arredonda para cima na metade, em inteiros", () => {
    expect(feeCents(10_000, 250)).toBe(250); // 2,5% de R$ 100,00
    expect(feeCents(199, 250)).toBe(5); // 4,975 -> 5
    expect(feeCents(10, 450)).toBe(0); // 0,45 -> 0
    expect(feeCents(11, 450)).toBe(0); // 0,495 -> 0
    expect(feeCents(1, 5000 / 10)).toBe(0);
    expect(feeCents(10, 500)).toBe(1); // 0,5 -> 1
    expect(feeCents(1, 2000)).toBe(0);
    expect(feeCents(3, 2000)).toBe(1); // 0,6 -> 1
    expect(feeCents(1_000_000_000, 2000)).toBe(200_000_000);
  });

  it("nunca passa do valor e o líquido é total − taxas", () => {
    for (const amount of [1, 2, 3, 99, 12_345]) expect(feeCents(amount, 2000)).toBeLessThanOrEqual(amount);
    expect(netCents(100_000, [2_500, 0, 750])).toBe(96_750);
  });

  it("lê o percentual digitado em bps (0 a 20%, 2 casas)", () => {
    expect(parseFeeBps("")).toBe(0);
    expect(parseFeeBps("2,5")).toBe(250);
    expect(parseFeeBps("3.25%")).toBe(325);
    expect(parseFeeBps("20")).toBe(2000);
    for (const bad of ["20,01", "21", "-1", "1,234", "abc", "1,"]) expect(parseFeeBps(bad)).toBeNull();
    expect(formatFeeBps(250)).toBe("2,5%");
    expect(formatFeeBps(325)).toBe("3,25%");
    expect(formatFeeBps(2000)).toBe("20%");
  });
});

describe("custo da linha parcial", () => {
  it("rateia extras em inteiros, meia-para-cima, e o restante leva todos os extras sobrando", () => {
    expect(lineCostCents(1000, 2, 100, 4)).toBe(2050); // 100 × 2/4 = 50
    expect(lineCostCents(1000, 1, 5, 2)).toBe(1003); // 2,5 -> 3
    expect(lineCostCents(1000, 1, 1, 3)).toBe(1000); // 0,33 -> 0
    expect(lineCostCents(1000, 2, 50, 2)).toBe(2050); // lote inteiro: todos os extras
    expect(lineCostCents(2_000_000_000, 10_000, 1_000_000_000, 10_000)).toBe(20_000_000_000_000 + 1_000_000_000); // sem estouro de 2^31
  });
});
