import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/session";
import { listRecentSales } from "@/features/vendas/service";
import SalesPage from "./page";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ requireUser: vi.fn() }));
vi.mock("@/features/vendas/service", () => ({ listRecentSales: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe("/vendas", () => {
  it("sem sessão redireciona sem consultar o banco", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("REDIRECT:/login"));
    await expect(SalesPage()).rejects.toThrow("REDIRECT:/login");
    expect(listRecentSales).not.toHaveBeenCalled();
  });

  it("com sessão lista as vendas recentes", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "u1", email: "a@b.com" });
    vi.mocked(listRecentSales).mockResolvedValue([]);
    await SalesPage();
    expect(listRecentSales).toHaveBeenCalledOnce();
  });
});
