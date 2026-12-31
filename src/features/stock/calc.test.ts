import { expect, it } from "vitest";
import { MAX_CENTS } from "@/lib/money";
import { totalCostCents } from "./calc";

it("custo total = unitário × quantidade + extras", () => {
  expect(totalCostCents(150000, 1, 21500)).toBe(171500);
  expect(totalCostCents(1999, 10, 500)).toBe(20490);
  expect(totalCostCents(1999, 3, 0)).toBe(5997);
});

it("não perde precisão no pior caso permitido", () => {
  expect(totalCostCents(MAX_CENTS, 10_000, 4 * MAX_CENTS)).toBe(1_000_400_000_000);
});
