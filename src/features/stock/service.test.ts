import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { createStockItem, searchStockItems } from "./service";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/db", () => ({ getDb: vi.fn() }));

const input = {
  kind: "serialized", description: "iPhone 13", category: "Celular", condition: "used", acquisitionCost: "2.500,00",
  intendedPrice: "3.200,00", supplier: "Maria", enteredOn: "2026-01-10", imei: "356938035643809", freight: "15,00",
};

// Imita o erro do Drizzle: erro do `pg` dentro de `cause`.
const pgError = (code: string, constraint?: string) => Object.assign(new Error("query failed"), { cause: { code, constraint } });

beforeEach(() => vi.mocked(getDb).mockReset());

describe("createStockItem", () => {
  it("não toca no banco com entrada inválida", async () => {
    const result = await createStockItem({ ...input, imei: undefined });
    expect(result).toEqual({ ok: false, errors: { imei: "Informe o IMEI ou o S/N." } });
    expect(getDb).not.toHaveBeenCalled();
  });

  it("grava item e custos extras na mesma transação", async () => {
    const inserts: unknown[] = [];
    const tx = {
      insert: () => ({ values: (v: unknown) => { inserts.push(v); return { returning: async () => [{ id: "item-1" }] }; } }),
    };
    vi.mocked(getDb).mockReturnValue({ transaction: (cb: (t: unknown) => Promise<unknown>) => cb(tx) } as never);
    expect(await createStockItem(input)).toEqual({ ok: true, id: "item-1" });
    expect(inserts[0]).toMatchObject({ imei: "356938035643809", serialNumber: null, acquisitionCostCents: 250000, quantity: 1 });
    expect(inserts[1]).toEqual([{ itemId: "item-1", type: "freight", amountCents: 1500 }]);
  });

  it.each([
    ["stock_items_imei_unique", { imei: "IMEI já cadastrado." }],
    ["stock_items_serial_number_unique", { serialNumber: "S/N já cadastrado." }],
  ])("rejeita duplicidade (%s)", async (constraint, errors) => {
    vi.mocked(getDb).mockReturnValue({ transaction: async () => { throw pgError("23505", constraint); } } as never);
    expect(await createStockItem(input)).toEqual({ ok: false, errors });
  });

  it("repropaga outros erros do banco", async () => {
    vi.mocked(getDb).mockReturnValue({ transaction: async () => { throw pgError("08006"); } } as never);
    await expect(createStockItem(input)).rejects.toThrow("query failed");
  });
});

describe("searchStockItems", () => {
  const dialect = new PgDialect();
  function fakeSelect(rows: unknown[] = []) {
    const seen: { where?: unknown; limit?: number; order?: unknown[] } = {};
    const chain = {
      from: () => chain,
      where: (w: unknown) => { seen.where = w; return chain; },
      orderBy: (...o: unknown[]) => { seen.order = o; return chain; },
      limit: async (n: number) => { seen.limit = n; return rows; },
    };
    vi.mocked(getDb).mockReturnValue({ select: () => chain } as never);
    return seen;
  }
  const row = { id: "i1", acquisitionCostCents: 1000, quantity: 3, extraCostsCents: 500, totalCostCents: 3500 };

  it("termo acima de 40 caracteres não consulta o banco", async () => {
    expect(await searchStockItems("1".repeat(41))).toEqual([]);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("vazio lista tudo, limitado a 100, mais recentes primeiro, com custo restante vindo do SQL", async () => {
    const seen = fakeSelect([row]);
    const [item] = await searchStockItems(undefined);
    expect(item.totalCostCents).toBe(3500);
    expect(seen.where).toBeUndefined();
    expect(seen.limit).toBe(100);
    expect(seen.order!.map((o) => dialect.sqlToQuery(o as never).sql)).toEqual([
      expect.stringMatching(/"entered_on" desc/), expect.stringMatching(/"created_at" desc/), expect.stringMatching(/"id" desc/),
    ]);
  });

  it("termo de 40 caracteres busca por IMEI (só dígitos), S/N, descrição ou categoria com curingas escapados", async () => {
    const seen = fakeSelect();
    await searchStockItems(" 3569-38 ");
    const q = dialect.sqlToQuery(seen.where as never);
    expect(q.sql).toMatch(/"imei" ilike .* or .*"serial_number" ilike .* or .*"description" ilike .* or .*"category" ilike/);
    expect(q.params).toEqual(["%356938%", "%3569-38%", "%3569-38%", "%3569-38%"]);
    await searchStockItems("50%_a");
    expect(dialect.sqlToQuery(seen.where as never).params).toContain("%50\\%\\_a%");
    await searchStockItems("a_".repeat(20));
    expect(seen.limit).toBe(100);
  });

  it("filtra por status, sozinho ou com o termo", async () => {
    const seen = fakeSelect();
    await searchStockItems(undefined, "in_repair");
    expect(dialect.sqlToQuery(seen.where as never).params).toEqual(["in_repair"]);
  });
});
