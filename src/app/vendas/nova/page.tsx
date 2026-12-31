import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/features/auth/session";
import { clientIdSchema } from "@/features/clientes/schema";
import { getClient, searchClients } from "@/features/clientes/service";
import { searchStockItems } from "@/features/stock/service";
import { todayInFortaleza } from "@/lib/dates";
import { SaleForm } from "../sale-form";

export const metadata: Metadata = { title: "Nova venda · Estok" };

export default async function NewSalePage({ searchParams }: PageProps<"/vendas/nova">) {
  await requireUser();
  const { cliente } = await searchParams;
  const preselected = typeof cliente === "string" && clientIdSchema.safeParse(cliente).success ? cliente : undefined;
  const [items, clients, chosen] = await Promise.all([searchStockItems(undefined, "in_stock"), searchClients(undefined), preselected ? getClient(preselected) : null]);
  // O cliente escolhido pode estar além dos 100 primeiros da lista.
  const options = chosen && !clients.some((c) => c.id === chosen.id) ? [chosen, ...clients] : clients;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4 md:max-w-2xl">
      <Link href="/estoque" className="inline-flex min-h-11 items-center underline">Estoque</Link>
      <h1 className="text-2xl font-semibold">Nova venda</h1>
      <SaleForm items={items} clients={options.map((c) => ({ id: c.id, name: c.name }))} defaultClientId={chosen?.id} today={todayInFortaleza()} />
    </main>
  );
}
