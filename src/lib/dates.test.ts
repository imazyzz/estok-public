import { expect, it } from "vitest";
import { formatDateBR, isIsoDate, todayInFortaleza } from "./dates";

it("usa o dia de America/Fortaleza (UTC-3), não o de UTC", () => {
  expect(todayInFortaleza(new Date("2026-10-17T02:30:00Z"))).toBe("2026-10-16");
  expect(todayInFortaleza(new Date("2026-10-17T03:00:00Z"))).toBe("2026-10-17");
});

it("valida e formata datas", () => {
  expect(isIsoDate("2026-02-28")).toBe(true);
  expect(isIsoDate("2026-02-30")).toBe(false);
  expect(isIsoDate("17/10/2026")).toBe(false);
  expect(formatDateBR("2026-10-17")).toBe("17/10/2026");
});
