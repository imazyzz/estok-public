import { describe, expect, it } from "vitest";
import { averageTicketCents, defaultPeriod, parsePeriod, PERIOD_ERROR, periodTotals, shareBasisPoints } from "./calc";

const today = "2026-10-19";
const fallback = { ...defaultPeriod(today), error: PERIOD_ERROR };

describe("parsePeriod", () => {
  it("padrão: dia 1 do mês até hoje", () => {
    expect(parsePeriod({}, today)).toEqual({ de: "2026-10-01", ate: today });
  });
  it("aceita intervalo válido, inclusive um dia só", () => {
    expect(parsePeriod({ de: "2026-01-01", ate: "2026-03-31" }, today)).toEqual({ de: "2026-01-01", ate: "2026-03-31" });
    expect(parsePeriod({ de: today, ate: today }, today)).toEqual({ de: today, ate: today });
  });
  it("limite de 366 dias", () => {
    expect(parsePeriod({ de: "2026-01-01", ate: "2027-01-01" }, today).error).toBeUndefined(); // 366 dias
    expect(parsePeriod({ de: "2026-01-01", ate: "2027-01-02" }, today)).toEqual(fallback);
  });
  it.each([
    [{ de: "2026-10-20", ate: "2026-10-01" }],
    [{ de: "2026-02-30", ate: "2026-03-01" }],
    [{ de: "2026-10-01" }],
    [{ de: ["2026-10-01"], ate: "2026-10-02" }],
    [{ de: "abc", ate: "2026-10-02" }],
  ])("inválido %j volta ao padrão com mensagem", (raw) => {
    expect(parsePeriod(raw, today)).toEqual(fallback);
  });
});

describe("averageTicketCents", () => {
  it("null sem vendas", () => expect(averageTicketCents(0, 0)).toBeNull());
  it("metade para cima", () => {
    expect(averageTicketCents(5, 2)).toBe(3);
    expect(averageTicketCents(10001, 3)).toBe(3334);
    expect(averageTicketCents(10000, 3)).toBe(3333);
    expect(averageTicketCents(100, 1)).toBe(100);
  });
});

describe("periodTotals", () => {
  it("líquido e lucro bruto", () => {
    expect(periodTotals({ revenueCents: 100000, feesCents: 3000, costCents: 70000 })).toEqual({ netCents: 97000, grossProfitCents: 27000 });
  });
  it("prejuízo e faturamento zero dão lucro negativo", () => {
    expect(periodTotals({ revenueCents: 10000, feesCents: 500, costCents: 12000 }).grossProfitCents).toBe(-2500);
    expect(periodTotals({ revenueCents: 0, feesCents: 0, costCents: 5000 }).grossProfitCents).toBe(-5000);
  });
});

describe("shareBasisPoints", () => {
  it("calcula a fração em pontos-base, metade para cima", () => {
    expect(shareBasisPoints(1, 3)).toBe(3333);
    expect(shareBasisPoints(1, 8)).toBe(1250);
    expect(shareBasisPoints(-500, 10_000)).toBe(-500);
  });
  it("nunca devolve -0 e aceita parte maior que o todo", () => {
    expect(Object.is(shareBasisPoints(-1, 20_000), 0)).toBe(true);
    expect(shareBasisPoints(12_000, 10_000)).toBe(12_000);
  });
  it("sem todo positivo devolve null", () => {
    expect(shareBasisPoints(5, 0)).toBeNull();
    expect(shareBasisPoints(5, -1)).toBeNull();
  });
});
