import Link from "next/link";
import { CONDITION_LABELS, STATUS_LABELS } from "@/features/stock/constants";
import type { StockTraceView } from "@/features/stock/trace";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export function StockList({ items, query, filtered }: { items: StockTraceView[]; query?: string; filtered?: boolean }) {
  if (items.length === 0) {
    return (
      <p className="text-ink-muted">
        {query || filtered ? <>Nenhum resultado{query && <> para “{query}”</>}. <Link href="/estoque" className="underline">Limpar busca</Link></> : "Nenhum item cadastrado ainda."}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id} className="rounded-lg border border-border p-3">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-medium"><Link href={`/estoque/${item.id}`} className="underline">{item.description}</Link></h3>
            <span className="shrink-0 rounded-full bg-surface-sunken px-2 py-0.5 text-sm text-ink">{STATUS_LABELS[item.status]}</span>
          </div>
          <p className="text-sm text-ink-muted">
            {item.category} · {CONDITION_LABELS[item.condition]}
            {item.kind === "quantity" && ` · ${item.quantity} un.`}
          </p>
          {item.imei && <p className="font-mono text-sm">IMEI {item.imei}</p>}
          {item.serialNumber && <p className="font-mono text-sm">S/N {item.serialNumber}</p>}
          <p className="text-sm text-ink-muted">{item.supplier} · entrada {formatDateBR(item.enteredOn)}</p>
          {item.sale && (
            <p className="text-sm">
              Vendido em {formatDateBR(item.sale.soldOn)} para{" "}
              {item.sale.buyer ? <Link href={`/clientes/${item.sale.buyer.id}`} className="underline">{item.sale.buyer.name}</Link> : "Consumidor não identificado"}
              {" · "}
              {item.sale.warrantyDays > 0 ? `garantia ${item.sale.warrantyDays} dias, até ${formatDateBR(item.sale.warrantyEndsOn)}` : "sem garantia"}
            </p>
          )}
          <p className="mt-1 font-medium">
            {item.kind === "quantity" && item.quantity === 0
              ? `Vendido por completo · custo vendido ${formatBRL(item.soldCostCents)}`
              : `${item.allocatedCents > 0 ? "Custo restante" : "Custo total"} ${formatBRL(item.totalCostCents)}`}
          </p>
          <p className="text-sm text-ink-muted">
            Venda pretendida {formatBRL(item.intendedPriceCents)}
            {item.extraCostsCents > 0 && ` · extras ${formatBRL(item.extraCostsCents)}`}
            {item.allocatedCents > 0 && ` (${formatBRL(item.allocatedCents)} já rateados em vendas)`}
          </p>
        </li>
      ))}
    </ul>
  );
}
