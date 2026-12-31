import Link from "next/link";
import { formatFeeBps } from "@/features/vendas/calc";
import { PAYMENT_LABELS } from "@/features/vendas/constants";
import type { PurchaseView } from "@/features/vendas/service";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { CancelSale } from "./cancel-sale";

const payText = (x: PurchaseView["payments"][number]) =>
  `${PAYMENT_LABELS[x.method]}${x.installments ? ` ${x.installments}x` : ""} ${formatBRL(x.amountCents)}${x.feeBps ? ` (taxa ${formatFeeBps(x.feeBps)} = ${formatBRL(x.feeCents)})` : ""}${x.received ? ` (${x.received.description})` : ""}`;
const ident = (r: { imei: string | null; serialNumber: string | null }) => [r.imei && `IMEI ${r.imei}`, r.serialNumber && `S/N ${r.serialNumber}`].filter(Boolean).join(", ");

/** `showClient`: lista geral de vendas (nome do cliente com link, ou consumidor não identificado). */
export function PurchaseHistory({ purchases, showClient = false }: { purchases: PurchaseView[]; showClient?: boolean }) {
  if (purchases.length === 0) return <p className="text-ink-muted">{showClient ? "Nenhuma venda registrada." : "Nenhuma compra registrada."}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {purchases.map((p) => (
        <li key={p.id} className="rounded-lg border border-border p-3">
          {showClient && (
            <p className="font-medium">
              {p.clientId ? <Link href={`/clientes/${p.clientId}`} className="underline">{p.clientName}</Link> : "Consumidor não identificado"}
            </p>
          )}
          <p className="font-medium">{formatDateBR(p.soldOn)} · {formatBRL(p.totalCents)}{p.canceledOn && <span className="ml-2 rounded bg-danger-tint px-2 py-0.5 text-sm text-danger">Cancelada em {formatDateBR(p.canceledOn)}</span>}</p>
          <ul className="mt-1">
            {p.items.map((i, n) => (
              <li key={n} className="text-sm">
                {i.quantity > 1 && `${i.quantity}× `}{i.description} · {formatBRL(i.priceCents)}
                {i.imei && <span className="block font-mono">IMEI {i.imei}</span>}
                {i.serialNumber && <span className="block font-mono">S/N {i.serialNumber}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-ink-muted">
            {p.payments.map(payText).join(" + ")}
            {` · líquido ${formatBRL(p.netCents)}`}
            {p.discountCents > 0 && ` · desconto ${formatBRL(p.discountCents)}`}
            {p.warrantyDays > 0 && ` · garantia ${p.warrantyDays} dias`}
          </p>
          {p.canceledOn && p.payments.filter((x) => x.received).map((x, n) => (
            <p key={n} role="note" className="mt-1 rounded bg-warning-tint p-2 text-sm text-warning">
              Item recebido em troca (<Link href={`/estoque/${x.received!.id}`} className="underline">{x.received!.description}{ident(x.received!) && `, ${ident(x.received!)}`}</Link>) permanece no estoque — decida manualmente.
            </p>
          ))}
          {!p.canceledOn && <CancelSale saleId={p.id} label={`${formatDateBR(p.soldOn)}, ${formatBRL(p.totalCents)}`} hasTradeIn={p.payments.some((x) => x.received)} />}
        </li>
      ))}
    </ul>
  );
}
