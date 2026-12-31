import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { getClient, searchClients } from "@/features/clientes/service";
import { listClientPurchases } from "@/features/vendas/service";
import ClientPage from "./[id]/page";
import ClientsPage from "./page";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
}));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/clientes/service", () => ({ searchClients: vi.fn(), getClient: vi.fn(), createClient: vi.fn() }));
vi.mock("@/features/vendas/service", () => ({ listClientPurchases: vi.fn() }));

const listProps = (q?: string) => ({ searchParams: Promise.resolve(q ? { q } : {}) }) as never;
const detailProps = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
});

describe("rotas de clientes exigem sessão", () => {
  it("/clientes redireciona sem consultar o banco", async () => {
    await expect(ClientsPage(listProps("maria"))).rejects.toThrow("REDIRECT:/login");
    expect(searchClients).not.toHaveBeenCalled();
  });

  it("/clientes/[id] redireciona sem consultar o banco", async () => {
    await expect(ClientPage(detailProps("x"))).rejects.toThrow("REDIRECT:/login");
    expect(getClient).not.toHaveBeenCalled();
  });

  it("com sessão, repassa o termo da busca", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(searchClients).mockResolvedValue([]);
    await ClientsPage(listProps("maria"));
    expect(searchClients).toHaveBeenCalledWith("maria");
  });

  it("termo que é um CPF válido não é buscado e volta à lista limpa", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    await expect(ClientsPage(listProps("529.982.247-25"))).rejects.toThrow("REDIRECT:/clientes");
    expect(searchClients).not.toHaveBeenCalled();
  });

  it("cliente inexistente dá 404", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(getClient).mockResolvedValue(null);
    await expect(ClientPage(detailProps("0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f"))).rejects.toThrow("NOT_FOUND");
    expect(listClientPurchases).not.toHaveBeenCalled();
  });

  it("cliente existente carrega o histórico de compras dele", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(getClient).mockResolvedValue({ id: "c1", name: "Ana", phone: "85987654321", cpfMasked: null, createdAt: new Date() });
    vi.mocked(listClientPurchases).mockResolvedValue([]);
    await ClientPage(detailProps("c1"));
    expect(listClientPurchases).toHaveBeenCalledWith("c1");
  });
});
