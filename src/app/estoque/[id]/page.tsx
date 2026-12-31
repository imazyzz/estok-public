import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/features/auth/session";
import { CONDITION_LABELS, EXTRA_COST_LABELS, STATUS_LABELS } from "@/features/stock/constants";
import { getStockItemDetail } from "@/features/stock/costs";
import { MANUAL_STATUSES } from "@/features/stock/status";
import { getTradeInOrigin } from "@/features/vendas/trade-in";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { AddCostForm, RemoveCostForm, StatusForm } from "./item-forms";

export const metadata: Metadata = { title: "Item · Estok" };

export default async function StockItemPage({ params }: PageProps<"/estoque/[id]">) {
  await requireUser();
  const { id } = await params;
  const item = await getStockItemDetail(id);
  if (!item) notFound();
  const origin = await getTradeInOrigin(item.id);
  const sold = item.status === "sold";
  const soldOut = item.kind === "quantity" && item.quantity === 0;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4 md:max-w-2xl">
      <Link href="/estoque" className="inline-flex min-h-11 items-center underline">Estoque</Link>
      <header>
        <h1 className="text-2xl font-semibold">{item.description}</h1>
        <p className="text-ink-muted">
          {item.category} · {CONDITION_LABELS[item.condition]}{item.kind === "quantity" && ` · ${item.quantity} un.`} · {STATUS_LABELS[item.status]}
        </p>
        {item.imei && <p className="font-mono text-sm">IMEI {item.imei}</p>}
        {item.serialNumber && <p className="font-mono text-sm">S/N {item.serialNumber}</p>}
        <p className="text-sm text-ink-muted">{item.supplier} · entrada {formatDateBR(item.enteredOn)}</p>
      </header>
      <section aria-labelledby="custos" className="flex flex-col gap-3">
        <h2 id="custos" className="text-xl font-semibold">Custos</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          {!soldOut && (
            <>
              <dt>Aquisição{item.quantity > 1 && ` (${item.quantity} × ${formatBRL(item.acquisitionCostCents)})`}</dt>
              <dd>{formatBRL(item.acquisitionCostCents * item.quantity)}</dd>
            </>
          )}
          {item.costs.map((c) => (
            <div key={c.id} className="col-span-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <dt>{EXTRA_COST_LABELS[c.type]}</dt>
              <dd className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-3">
                {formatBRL(c.amountCents)}
                {!sold && <RemoveCostForm itemId={item.id} costId={c.id} label={`${EXTRA_COST_LABELS[c.type]} ${formatBRL(c.amountCents)}`} />}
              </dd>
            </div>
          ))}
          {item.allocatedCents > 0 && !soldOut && (
            <>
              <dt>Extras já rateados em vendas ativas</dt>
              <dd>−{formatBRL(item.allocatedCents)}</dd>
            </>
          )}
          {soldOut ? (
            <>
              <dt className="font-semibold">Vendido por completo · custo vendido</dt>
              <dd className="font-semibold">{formatBRL(item.soldCostCents)}</dd>
            </>
          ) : (
            <>
              <dt className="font-semibold">{item.allocatedCents > 0 ? "Custo restante" : "Custo total"}</dt>
              <dd className="font-semibold">{formatBRL(item.totalCostCents)}</dd>
            </>
          )}
        </dl>
        {sold ? <p className="text-ink-muted">Item vendido: custos e status só mudam por venda ou cancelamento.</p> : <AddCostForm itemId={item.id} />}
      </section>
      {!sold && (
        <section aria-labelledby="status-titulo" className="flex flex-col gap-3">
          <h2 id="status-titulo" className="text-xl font-semibold">Status</h2>
          <StatusForm itemId={item.id} current={item.status} options={MANUAL_STATUSES} />
        </section>
      )}
      {origin && (
        <section aria-labelledby="origem" className="flex flex-col gap-1">
          <h2 id="origem" className="text-xl font-semibold">Recebido em troca</h2>
          <p>
            Venda de {formatDateBR(origin.soldOn)}{origin.canceledOn && ` (cancelada em ${formatDateBR(origin.canceledOn)})`}
            {origin.client ? <> · <Link href={`/clientes/${origin.client.id}`} className="underline">{origin.client.name}</Link></> : " · consumidor não identificado"}
          </p>
        </section>
      )}
    </main>
  );
}
