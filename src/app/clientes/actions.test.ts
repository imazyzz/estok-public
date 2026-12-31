import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { createClient } from "@/features/clientes/service";
import { createClientAction } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/clientes/service", () => ({ createClient: vi.fn() }));

const empty = { ok: false, errors: {}, values: {} };
const user = { id: "u1", email: "a@b.com" };
beforeEach(() => vi.clearAllMocks());

describe("createClientAction", () => {
  it("rejeita chamada sem sessão e não grava", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(createClientAction(empty, new FormData())).rejects.toThrow("REDIRECT:/login");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("com sessão repassa só os campos de texto do formulário", async () => {
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(createClient).mockResolvedValue({ ok: true, id: "c1" });
    const data = new FormData();
    data.set("name", "Maria");
    data.set("extra", "fora");
    data.set("$ACTION_ID_x", "interno");
    data.set("arquivo", new File(["x"], "x.txt"));
    expect(await createClientAction(empty, data)).toEqual({ ok: true, errors: {}, values: {}, id: "c1" });
    expect(createClient).toHaveBeenCalledWith({ name: "Maria" });
  });

  it("erro de validação devolve erros e os valores digitados", async () => {
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(createClient).mockResolvedValue({ ok: false, errors: { cpf: "CPF inválido. Confira os 11 dígitos." } });
    const data = new FormData();
    data.set("cpf", "123");
    expect(await createClientAction(empty, data)).toEqual({ ok: false, errors: { cpf: "CPF inválido. Confira os 11 dígitos." }, values: { cpf: "123" } });
  });

  it("falha do service devolve mensagem genérica", async () => {
    vi.mocked(requireUser).mockResolvedValue(user);
    vi.mocked(createClient).mockRejectedValue(new Error("detalhe interno"));
    const state = await createClientAction(empty, new FormData());
    expect(state.errors).toEqual({ form: "Não foi possível salvar. Tente de novo." });
    expect(JSON.stringify(state)).not.toContain("detalhe interno");
  });
});
