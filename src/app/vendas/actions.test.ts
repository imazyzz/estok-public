import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { createSale } from "@/features/vendas/service";
import { createSaleAction } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/vendas/service", () => ({ createSale: vi.fn() }));

const empty = { ok: false, errors: {}, values: {} };
const A = "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f";
beforeEach(() => vi.clearAllMocks());

function form() {
  const data = new FormData();
  data.set(`item_${A}`, "on");
  data.set(`price_${A}`, "10,00");
  data.set("payMethod_0", "pix");
  data.set("payAmount_0", "10,00");
  data.set("$ACTION_ID_x", "interno");
  data.set("arquivo", new File(["x"], "x.txt"));
  return data;
}

describe("createSaleAction", () => {
  it("rejeita chamada sem sessão e não grava", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(createSaleAction(empty, form())).rejects.toThrow("REDIRECT:/login");
    expect(createSale).not.toHaveBeenCalled();
  });

  it("com sessão monta a entrada só com os campos do formulário", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(createSale).mockResolvedValue({ ok: true, id: "s1" });
    expect(await createSaleAction(empty, form())).toEqual({ ok: true, errors: {}, values: {} });
    const sent = JSON.stringify(vi.mocked(createSale).mock.calls[0][0]);
    expect(sent).toContain(A);
    expect(sent).not.toContain("interno");
    expect(sent).not.toContain("x.txt");
  });

  it("erro do service volta ligado ao campo, com os valores digitados", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(createSale).mockResolvedValue({ ok: false, errors: { "items.0.price": "Preço: valor inválido", "payments.0.amount": "Valor inválido" } });
    const state = await createSaleAction(empty, form());
    expect(state.errors).toEqual({ [`price_${A}`]: "Preço: valor inválido", payAmount_0: "Valor inválido" });
    expect(state.values.payAmount_0).toBe("10,00");
  });

  it("falha do service devolve mensagem genérica", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(createSale).mockRejectedValue(new Error("detalhe interno"));
    const state = await createSaleAction(empty, form());
    expect(JSON.stringify(state)).not.toContain("detalhe interno");
    expect(state.errors.form).toBeTruthy();
  });
});
