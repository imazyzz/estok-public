import { formatBRL } from "@/lib/money";
import { shareBasisPoints } from "@/features/painel/calc";
import type { Dashboard } from "@/features/painel/service";

const card = "rounded-xl border border-border bg-surface-raised p-5 shadow-raised";
const label = "text-xs font-semibold tracking-wider text-ink-muted uppercase";
const pct = (bp: number | null) => (bp === null ? "—" : `${bp < 0 ? "− " : ""}${(Math.abs(bp) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

function Kpi({ title, value, hint, tone }: { title: string; value: string; hint?: string; tone?: "success" | "danger" }) {
  return (
    <div className={`${card} flex min-w-0 flex-col gap-1`}>
      <dt className={label}>{title}</dt>
      <dd className={`text-3xl font-bold tracking-tight tabular-nums ${tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : ""}`}>{value}</dd>
      {hint && <dd className="text-sm text-ink-muted">{hint}</dd>}
    </div>
  );
}

/** Faixa de KPIs do período: o lucro bruto vem destacado com a margem sobre o faturamento. */
export function PeriodMetrics({ period }: { period: Dashboard["period"] }) {
  const margin = shareBasisPoints(period.grossProfitCents, period.revenueCents);
  const profit = period.grossProfitCents;
  return (
    <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi title="Faturamento" value={formatBRL(period.revenueCents)} hint="Inclui o crédito de trocas" />
      <Kpi title="Lucro bruto" value={`${profit > 0 ? "+ " : profit < 0 ? "− " : ""}${formatBRL(Math.abs(profit))}`} tone={profit > 0 ? "success" : profit < 0 ? "danger" : undefined}
        hint={margin === null ? (period.sales === 0 ? "Sem vendas no período" : "Margem indisponível: faturamento zero") : `${profit < 0 ? "Prejuízo · " : ""}Margem sobre o faturamento: ${pct(margin)}`} />
      <Kpi title="Vendas" value={String(period.sales)} hint="Não canceladas" />
      <Kpi title="Ticket médio" value={period.averageTicketCents === null ? "—" : formatBRL(period.averageTicketCents)} />
    </dl>
  );
}

const SEGMENTS = [
  { key: "cost", name: "Custo dos itens", bar: "bg-brand", dot: "bg-brand" },
  { key: "fees", name: "Taxas de cartão", bar: "bg-accent", dot: "bg-accent" },
  { key: "profit", name: "Lucro bruto", bar: "bg-success", dot: "bg-success" },
] as const;

/** Para onde vai o faturamento: barra proporcional com legenda em texto (a barra é apoio visual). */
export function RevenueBreakdown({ period }: { period: Dashboard["period"] }) {
  const values = { cost: period.costCents, fees: period.feesCents, profit: period.grossProfitCents };
  const hasSales = period.sales > 0;
  const hasRevenue = period.revenueCents > 0;
  // Com prejuízo, custo + taxas passam do faturamento: a barra usa o maior dos dois como 100% e o lucro some.
  const barBase = Math.max(period.revenueCents, period.costCents + period.feesCents);
  const loss = period.grossProfitCents < 0;
  return (
    <section aria-labelledby="composicao" className={`${card} flex flex-col gap-4`}>
      <div>
        <h2 id="composicao" className="text-xl font-semibold">Para onde vai o faturamento</h2>
        <p className="text-sm text-ink-muted">Venda líquida: {formatBRL(period.netCents)}</p>
      </div>
      {hasRevenue ? (
        <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full bg-surface-sunken">
          {SEGMENTS.map((s) => (
            <span key={s.key} className={`${s.bar} shrink-0`} style={{ width: `${Math.max(0, (shareBasisPoints(values[s.key], barBase) ?? 0) / 100)}%` }} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg bg-surface-sunken p-3 text-sm text-ink-muted">
          {hasSales ? "Sem faturamento para dividir no período." : "Sem vendas no período. Registre uma venda para ver a divisão."}
        </p>
      )}
      {loss && hasRevenue && <p className="text-sm font-medium text-danger">Custos e taxas superam o faturamento: prejuízo no período.</p>}
      <ul className="flex flex-col divide-y divide-border">
        {SEGMENTS.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3 py-2.5">
            <span className="flex items-center gap-2.5"><span aria-hidden="true" className={`size-3 rounded-sm ${s.dot}`} />{s.name}</span>
            <span className="text-right tabular-nums"><strong className="font-semibold">{values[s.key] < 0 ? "− " : ""}{formatBRL(Math.abs(values[s.key]))}</strong>{hasRevenue && <span className="ml-2 text-sm text-ink-muted">{pct(shareBasisPoints(values[s.key], period.revenueCents))}</span>}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Estoque atual: custo, valor potencial e a margem potencial (previsão, única cor âmbar da tela). */
export function StockMetrics({ stock }: { stock: Dashboard["stock"] }) {
  const forecast = stock.potentialCents - stock.costCents;
  return (
    <section aria-labelledby="estoque-atual" className={`${card} flex flex-col gap-4`}>
      <div>
        <h2 id="estoque-atual" className="text-xl font-semibold">Estoque atual</h2>
        <p className="text-sm text-ink-muted">{stock.items} itens · {stock.units} unidades. Disponível, reservado e em conserto.</p>
      </div>
      <dl className="flex flex-col divide-y divide-border">
        <div className="flex items-baseline justify-between gap-3 py-2.5"><dt>Custo total</dt><dd className="text-xl font-bold tabular-nums">{formatBRL(stock.costCents)}</dd></div>
        <div className="flex items-baseline justify-between gap-3 py-2.5"><dt>Valor potencial</dt><dd className="text-xl font-bold tabular-nums">{formatBRL(stock.potentialCents)}</dd></div>
        <div className="flex items-baseline justify-between gap-3 py-2.5">
          <dt>Lucro potencial</dt>
          <dd className="rounded-sm bg-accent px-2 text-xl font-bold tabular-nums text-on-accent">{forecast < 0 ? "− " : ""}{formatBRL(Math.abs(forecast))}</dd>
        </div>
      </dl>
      <p className="text-sm text-ink-muted">Previsão: preços pretendidos menos o custo, se tudo vender pelo preço cadastrado.</p>
    </section>
  );
}
