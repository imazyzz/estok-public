import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/features/auth/session";
import { getClient } from "@/features/clientes/service";
import { formatPhone } from "@/features/clientes/validators";
import { listClientPurchases } from "@/features/vendas/service";
import { PurchaseHistory } from "../purchase-history";

export const metadata: Metadata = { title: "Cliente · Estok" };

export default async function ClientPage({ params }: PageProps<"/clientes/[id]">) {
  await requireUser();
  const { id } = await params;
  const client = await getClient(id);
  if (!client) notFound();
  const purchases = await listClientPurchases(client.id);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4 md:max-w-2xl">
      <Link href="/clientes" className="inline-flex min-h-11 items-center underline">Clientes</Link>
      <h1 className="text-2xl font-semibold">{client.name}</h1>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-ink-muted">Telefone</dt>
        <dd>{formatPhone(client.phone)}</dd>
        <dt className="text-ink-muted">CPF</dt>
        <dd>{client.cpfMasked ?? "Não informado"}</dd>
      </dl>
      <section aria-labelledby="historico" className="flex flex-col gap-2">
        <h2 id="historico" tabIndex={-1} className="text-xl font-semibold outline-none">Histórico de compras</h2>
        <PurchaseHistory purchases={purchases} />
        <Link href={`/vendas/nova?cliente=${client.id}`} className="inline-flex min-h-11 items-center underline">Registrar venda</Link>
      </section>
    </main>
  );
}
