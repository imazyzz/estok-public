import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/features/auth/session";
import { listRecentSales } from "@/features/vendas/service";
import { PurchaseHistory } from "../clientes/purchase-history";

export const metadata: Metadata = { title: "Vendas · Estok" };

export default async function SalesPage() {
  await requireUser();
  const sales = await listRecentSales();

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4 md:max-w-2xl">
      <Link href="/estoque" className="inline-flex min-h-11 items-center underline">Estoque</Link>
      <div className="flex items-center justify-between gap-4">
        <h1 id="historico" tabIndex={-1} className="text-2xl font-semibold outline-none">Vendas</h1>
        <Link href="/vendas/nova" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">Nova venda</Link>
      </div>
      <p className="text-sm text-ink-muted">Últimas 50 vendas, da mais recente para a mais antiga.</p>
      <PurchaseHistory purchases={sales} showClient />
    </main>
  );
}
