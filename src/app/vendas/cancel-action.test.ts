import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { cancelSale } from "@/features/vendas/cancel";
import { cancelSaleAction } from "./cancel-action";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/vendas/cancel", () => ({ cancelSale: vi.fn() }));

const SALE = "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f";
beforeEach(() => vi.clearAllMocks());

function form(extra: Record<string, string> = {}) {
  const data = new FormData();
  data.set("saleId", SALE);
  for (const [k, v] of Object.entries(extra)) data.set(k, v);
  return data;
}

describe("cancelSaleAction", () => {
  it("sem sessão não cancela", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(cancelSaleAction({ ok: false }, form())).rejects.toThrow("REDIRECT:/login");
    expect(cancelSale).not.toHaveBeenCalled();
  });

  it("com sessão repassa só o id da venda", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(cancelSale).mockResolvedValue({ ok: true });
    expect(await cancelSaleAction({ ok: false }, form({ status: "in_stock", total: "1" }))).toEqual({ ok: true });
    expect(cancelSale).toHaveBeenCalledWith(SALE);
  });

  it("id ausente ou arquivo vira string vazia", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(cancelSale).mockResolvedValue({ ok: false, error: "Venda não encontrada." });
    const data = new FormData();
    data.set("saleId", new File(["x"], "x.txt"));
    expect(await cancelSaleAction({ ok: false }, data)).toEqual({ ok: false, error: "Venda não encontrada." });
    expect(cancelSale).toHaveBeenCalledWith("");
  });

  it("falha do service devolve mensagem genérica", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(cancelSale).mockRejectedValue(new Error("detalhe interno"));
    const state = await cancelSaleAction({ ok: false }, form());
    expect(JSON.stringify(state)).not.toContain("detalhe interno");
    expect(state.ok).toBe(false);
  });
});
