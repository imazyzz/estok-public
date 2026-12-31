import { describe, expect, it, vi } from "vitest";
import { addCostSchema, addExtraCost } from "./costs";
import { changeItemStatus, changeStatusSchema, MANUAL_STATUSES } from "./status";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: vi.fn(() => { throw new Error("db não deveria ser tocado"); }) }));

const id = "6f1c2b0e-5d3a-4b7e-9a10-2c8f4e1d7a33";

describe("addCostSchema", () => {
  it("converte valor em centavos", () => {
    expect(addCostSchema.parse({ itemId: id, type: "repair", amount: "1.234,56" })).toMatchObject({ amount: 123456 });
  });
  it.each(["0", "0,00", "-5", "abc", "1.000.000,01", ""])("recusa valor %j", (amount) => {
    expect(addCostSchema.safeParse({ itemId: id, type: "fee", amount }).success).toBe(false);
  });
  it("recusa tipo e id inválidos", () => {
    expect(addCostSchema.safeParse({ itemId: id, type: "x", amount: "1" }).success).toBe(false);
    expect(addCostSchema.safeParse({ itemId: "1", type: "fee", amount: "1" }).success).toBe(false);
  });
});

describe("changeStatusSchema", () => {
  it("nunca aceita sold como destino", () => {
    expect(MANUAL_STATUSES).not.toContain("sold");
    expect(changeStatusSchema.safeParse({ itemId: id, status: "sold" }).success).toBe(false);
    expect(changeStatusSchema.safeParse({ itemId: id, status: "in_repair" }).success).toBe(true);
  });
});

describe("serviços recusam entrada inválida sem tocar no banco", () => {
  it("custo", async () => {
    expect(await addExtraCost({ itemId: "x", type: "fee", amount: "1" })).toMatchObject({ ok: false });
  });
  it("status", async () => {
    expect(await changeItemStatus({ itemId: id, status: "sold" })).toMatchObject({ ok: false });
  });
});
