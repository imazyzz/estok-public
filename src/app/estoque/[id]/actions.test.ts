import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { removeExtraCost } from "@/features/stock/costs";
import { removeCostAction } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/stock/costs", () => ({ addExtraCost: vi.fn(), removeExtraCost: vi.fn() }));
vi.mock("@/features/stock/status", () => ({ changeItemStatus: vi.fn() }));

const prev = { ok: false, errors: {} };
beforeEach(() => vi.clearAllMocks());

describe("removeCostAction", () => {
  it("sem sessão não remove", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(removeCostAction(prev, new FormData())).rejects.toThrow("REDIRECT:/login");
    expect(removeExtraCost).not.toHaveBeenCalled();
  });

  it("repassa só itemId e costId; recusa do service vira erro do formulário", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(removeExtraCost).mockResolvedValue({ ok: false, error: "Item vendido: não é possível alterar o custo." });
    const data = new FormData();
    data.set("itemId", "i1");
    data.set("costId", "c1");
    data.set("outro", "x");
    expect(await removeCostAction(prev, data)).toEqual({ ok: false, errors: { form: "Item vendido: não é possível alterar o custo." } });
    expect(removeExtraCost).toHaveBeenCalledWith({ itemId: "i1", costId: "c1" });
  });

  it("falha inesperada devolve mensagem genérica", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(removeExtraCost).mockRejectedValue(new Error("detalhe interno"));
    const state = await removeCostAction(prev, new FormData());
    expect(state.errors.form).toBe("Não foi possível salvar. Tente de novo.");
  });
});
