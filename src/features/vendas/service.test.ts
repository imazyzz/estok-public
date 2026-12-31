import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { createSale } from "./service";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/db", () => ({ getDb: vi.fn() }));

const A = "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f";
const B = "1c1f5b4f-2c2d-4d2f-9e2b-3a4c5d6e7f80";
const input = {
  soldOn: "2026-01-10", discount: "",
  items: [{ stockItemId: A, price: "3.000,00" }, { stockItemId: B, price: "500,00" }],
  payments: [{ method: "pix", amount: "3.500,00" }],
};
const pgError = (code: string, constraint?: string) => Object.assign(new Error("query failed"), { cause: { code, constraint } });

// tx falso: registra as escritas e devolve o que `locked` mandar no SELECT ... FOR UPDATE.
function fakeDb(locked: { id: string; status: string; kind?: string; unit?: number; quantity?: number }[]) {
  const log: { op: string; values?: unknown }[] = [];
  const tx = {
    select: () => ({ from: () => ({ innerJoin: () => ({ innerJoin: () => ({ where: () => ({ groupBy: async () => [] }) }) }), where: () => ({ groupBy: async () => [{ itemId: A, total: 5_000 }], orderBy: () => ({ for: async (mode: string) => { log.push({ op: `lock:${mode}` }); return locked.map((l) => ({ kind: "serialized", unit: 100_000, quantity: 1, ...l })); } }) }) }) }),
    insert: () => ({ values: (values: unknown) => { log.push({ op: "insert", values }); return { returning: async () => [{ id: "sale-1" }], then: (r: (v: unknown) => void) => r(undefined) }; } }),
    update: () => ({ set: (values: unknown) => ({ where: async () => { log.push({ op: "update", values }); } }) }),
  };
  // Transação de verdade: erro dentro do callback propaga (rollback) e nada é considerado commitado.
  vi.mocked(getDb).mockReturnValue({ transaction: (cb: (t: unknown) => Promise<unknown>) => cb(tx) } as never);
  return log;
}

beforeEach(() => vi.mocked(getDb).mockReset());

describe("createSale", () => {
  it("não toca no banco quando os pagamentos não fecham o total", async () => {
    const result = await createSale({ ...input, payments: [{ method: "pix", amount: "3.499,99" }] });
    expect(result.ok).toBe(false);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("trava os itens, grava venda, baixa o estoque, itens e pagamentos na mesma transação", async () => {
    const log = fakeDb([{ id: A, status: "in_stock" }, { id: B, status: "in_stock" }]);
    expect(await createSale(input)).toEqual({ ok: true, id: "sale-1" });
    expect(log.map((l) => l.op)).toEqual(["lock:update", "insert", "insert", "update", "update", "insert"]);
    expect(log[1].values).toMatchObject({ clientId: null, totalCents: 350_000, discountCents: 0 });
    expect(log[2].values).toEqual([{ saleId: "sale-1", stockItemId: A, quantity: 1, priceCents: 300_000, costCents: 105_000 }, { saleId: "sale-1", stockItemId: B, quantity: 1, priceCents: 50_000, costCents: 100_000 }]);
    expect(log[3].values).toEqual({ status: "sold" });
    expect(log[5].values).toEqual([{ saleId: "sale-1", method: "pix", installments: null, amountCents: 350_000, feeBps: 0, feeCents: 0, receivedStockItemId: null }]);
  });

  it("item já vendido: nada é gravado e o erro aponta para os itens", async () => {
    const log = fakeDb([{ id: A, status: "in_stock" }, { id: B, status: "sold" }]);
    const result = await createSale(input);
    expect(result).toEqual({ ok: false, errors: { items: expect.stringContaining("não está mais em estoque") } });
    expect(log.map((l) => l.op)).toEqual(["lock:update"]);
  });

  it("quantidade acima do restante ou diferente de 1 em serializado: erro no campo, nada gravado", async () => {
    const log = fakeDb([{ id: A, status: "in_stock", kind: "quantity", quantity: 2 }, { id: B, status: "in_stock" }]);
    expect(await createSale({ ...input, items: [{ stockItemId: A, quantity: "3", price: "3.000,00" }, input.items[1]] }))
      .toEqual({ ok: false, errors: { "items.0.quantity": "Só restam 2 un. em estoque." } });
    expect(await createSale({ ...input, items: [input.items[0], { ...input.items[1], quantity: "2" }] }))
      .toEqual({ ok: false, errors: { "items.1.quantity": "Item serializado: quantidade 1." } });
    expect(log.map((l) => l.op)).toEqual(["lock:update", "lock:update"]);
  });

  it("item inexistente (menos linhas que o pedido) também recusa", async () => {
    fakeDb([{ id: A, status: "in_stock" }]);
    expect((await createSale(input)).ok).toBe(false);
  });

  it("cliente inexistente (23503) vira erro de campo; outras falhas sobem sem vazar valores", async () => {
    vi.mocked(getDb).mockReturnValue({ transaction: async () => { throw pgError("23503", "sales_client_id_clients_id_fk"); } } as never);
    expect(await createSale({ ...input, clientId: A })).toEqual({ ok: false, errors: { clientId: "Cliente não encontrado." } });
    vi.mocked(getDb).mockReturnValue({ transaction: async () => { throw pgError("57P01"); } } as never);
    await expect(createSale(input)).rejects.toThrow("query failed");
  });
});
