import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { logger } from "@/lib/logger";
import { cancelSale } from "./cancel";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/db", () => ({ getDb: vi.fn() }));

const SALE = "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f";
const A = "1c1f5b4f-2c2d-4d2f-9e2b-3a4c5d6e7f80";
const B = "2d2a6c5a-3d3e-4e3a-8f3c-4b5d6e7f8091";

// tx falso: registra a ordem das operações; `sale` é o que o SELECT ... FOR UPDATE da venda devolve.
function fakeDb(sale: { canceledOn: string | null } | undefined, restoredRows = 1) {
  const log: { op: string; values?: unknown }[] = [];
  const tx = {
    select: (cols: Record<string, unknown>) => ({ from: () => ({
      where: () => {
        if ("canceledOn" in cols) return { for: async (mode: string) => { log.push({ op: `lock-sale:${mode}` }); return sale ? [sale] : []; } };
        if ("stockItemId" in cols) { log.push({ op: "read-lines" }); return Promise.resolve([{ stockItemId: B, quantity: 1 }, { stockItemId: A, quantity: 1 }]); }
        return { orderBy: () => ({ for: async (mode: string) => { log.push({ op: `lock-items:${mode}` }); return [{ id: A, kind: "serialized" }, { id: B, kind: "serialized" }]; } }) };
      },
    }) }),
    update: () => ({ set: (values: unknown) => ({ where: () => {
      log.push({ op: "update", values });
      const rows = Array.from({ length: restoredRows }, (_, i) => ({ id: String(i) }));
      return Object.assign(Promise.resolve(), { returning: async () => rows });
    } }) }),
  };
  vi.mocked(getDb).mockReturnValue({ transaction: (cb: (t: unknown) => Promise<unknown>) => cb(tx) } as never);
  return log;
}

beforeEach(() => { vi.mocked(getDb).mockReset(); vi.mocked(logger.error).mockReset(); });

describe("cancelSale", () => {
  it("id que não é UUID não toca no banco", async () => {
    expect(await cancelSale("1; drop table sales")).toEqual({ ok: false, error: "Venda não encontrada." });
    expect(await cancelSale(undefined)).toEqual({ ok: false, error: "Venda não encontrada." });
    expect(getDb).not.toHaveBeenCalled();
  });

  it("trava a venda, depois os itens, devolve a in_stock e só então marca a venda", async () => {
    const log = fakeDb({ canceledOn: null });
    expect(await cancelSale(SALE)).toEqual({ ok: true });
    expect(log.map((l) => l.op)).toEqual(["lock-sale:update", "read-lines", "lock-items:update", "update", "update", "update"]);
    expect(log[3].values).toEqual({ status: "in_stock" });
    expect(log[5].values).toEqual({ canceledOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });

  it("item que não está sold: desfaz tudo, não marca a venda e não vaza detalhe", async () => {
    const log = fakeDb({ canceledOn: null }, 0);
    expect(await cancelSale(SALE)).toEqual({ ok: false, error: expect.stringContaining("mudou de situação") });
    expect(log.filter((l) => l.op === "update")).toHaveLength(1);
  });

  it("venda já cancelada: recusa e não altera itens", async () => {
    const log = fakeDb({ canceledOn: "2026-02-01" });
    expect(await cancelSale(SALE)).toEqual({ ok: false, error: "Esta venda já foi cancelada." });
    expect(log.map((l) => l.op)).toEqual(["lock-sale:update"]);
  });

  it("venda inexistente: recusa", async () => {
    fakeDb(undefined);
    expect(await cancelSale(SALE)).toEqual({ ok: false, error: "Venda não encontrada." });
  });

  it("falha do banco sobe e o log leva só code e constraint", async () => {
    vi.mocked(getDb).mockReturnValue({ transaction: async () => { throw Object.assign(new Error("valor secreto"), { cause: { code: "57P01" } }); } } as never);
    await expect(cancelSale(SALE)).rejects.toThrow();
    expect(logger.error).toHaveBeenCalledWith({ code: "57P01", constraint: undefined }, expect.any(String));
  });
});
