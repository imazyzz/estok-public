import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { averageTicketCents, periodTotals, type Period } from "./calc";

export type Dashboard = {
  stock: { items: number; units: number; costCents: number; potentialCents: number };
  period: {
    sales: number; revenueCents: number; feesCents: number; netCents: number;
    costCents: number; grossProfitCents: number; averageTicketCents: number | null;
  };
};

// Sem cast p/ bigint o Postgres devolve numeric/bigint como string; os valores cabem em Number.
const num = (v: unknown) => Number(v ?? 0);

/** Estoque atual (disponível, reservado, em conserto; item por quantidade conta só as unidades restantes) e vendas não canceladas do período, agregados no SQL. */
export async function getDashboard({ de, ate }: Pick<Period, "de" | "ate">): Promise<Dashboard> {
  const db = getDb();
  const [stockRes, periodRes] = await Promise.all([
    db.execute(sql`
      select count(*)::bigint as items,
        coalesce(sum(i.quantity), 0)::bigint as units,
        coalesce(sum(i.acquisition_cost_cents::bigint * i.quantity + c.extra - a.alloc), 0)::bigint as cost,
        coalesce(sum(i.intended_price_cents::bigint * i.quantity), 0)::bigint as potential
      from stock_items i
      left join lateral (select coalesce(sum(amount_cents), 0)::bigint as extra from stock_item_costs where item_id = i.id) c on true
      -- Extras já rateados a vendas parciais ativas (custo da linha − aquisição × unidades vendidas): o restante não os conta de novo.
      left join lateral (select coalesce(sum(si.cost_cents - i.acquisition_cost_cents::bigint * si.quantity), 0)::bigint as alloc
        from sale_items si join sales sl on sl.id = si.sale_id where si.stock_item_id = i.id and sl.canceled_on is null) a on true
      where i.status in ('in_stock', 'reserved', 'in_repair')`),
    // Pagamentos e itens agregados em subconsultas separadas: sem multiplicação por join.
    db.execute(sql`
      select count(*)::bigint as sales,
        coalesce(sum(s.total_cents), 0)::bigint as revenue,
        coalesce(sum(p.fees), 0)::bigint as fees,
        coalesce(sum(it.cost), 0)::bigint as cost
      from sales s
      left join (select sale_id, sum(fee_cents) as fees from sale_payments group by sale_id) p on p.sale_id = s.id
      left join (select sale_id, sum(cost_cents) as cost from sale_items group by sale_id) it on it.sale_id = s.id
      where s.canceled_on is null and s.sold_on between ${de}::date and ${ate}::date`),
  ]);
  const st = stockRes.rows[0] ?? {};
  const pe = periodRes.rows[0] ?? {};
  const revenueCents = num(pe.revenue);
  const feesCents = num(pe.fees);
  const costCents = num(pe.cost);
  const sales = num(pe.sales);
  return {
    stock: { items: num(st.items), units: num(st.units), costCents: num(st.cost), potentialCents: num(st.potential) },
    period: { sales, revenueCents, feesCents, costCents, ...periodTotals({ revenueCents, feesCents, costCents }), averageTicketCents: averageTicketCents(revenueCents, sales) },
  };
}
