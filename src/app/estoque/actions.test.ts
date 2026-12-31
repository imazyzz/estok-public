import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { createStockItem } from "@/features/stock/service";
import { createStockItemAction } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/stock/service", () => ({ createStockItem: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe("createStockItemAction", () => {
  it("rejeita chamada sem sessão e não grava", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(createStockItemAction({ ok: false, errors: {}, values: {} }, new FormData())).rejects.toThrow("REDIRECT:/login");
    expect(createStockItem).not.toHaveBeenCalled();
  });

  it("exige a sessão antes de gravar", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(createStockItem).mockResolvedValue({ ok: true, id: "i1" });
    await createStockItemAction({ ok: false, errors: {}, values: {} }, new FormData());
    expect(vi.mocked(requireUser).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(createStockItem).mock.invocationCallOrder[0]);
  });

  it("com sessão repassa só os campos de texto do formulário", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(createStockItem).mockResolvedValue({ ok: true, id: "i1" });
    const data = new FormData();
    data.set("imei", "123");
    data.set("$ACTION_ID_x", "interno");
    data.set("arquivo", new File(["x"], "x.txt"));
    expect(await createStockItemAction({ ok: false, errors: {}, values: {} }, data)).toEqual({ ok: true, errors: {}, values: {} });
    expect(createStockItem).toHaveBeenCalledWith({ imei: "123" });
  });

  it("erro do service devolve mensagem genérica e os valores digitados", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(createStockItem).mockRejectedValue(new Error("detalhe interno"));
    const data = new FormData();
    data.set("imei", "123");
    const state = await createStockItemAction({ ok: false, errors: {}, values: {} }, data);
    expect(state).toEqual({ ok: false, errors: { form: "Não foi possível salvar. Tente de novo." }, values: { imei: "123" } });
    expect(JSON.stringify(state)).not.toContain("detalhe interno");
  });
});
