import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/features/auth/session";
import { parsePeriod } from "@/features/painel/calc";
import { getDashboard } from "@/features/painel/service";
import { formatDateBR, todayInFortaleza } from "@/lib/dates";
import { PeriodMetrics, RevenueBreakdown, StockMetrics } from "./dashboard";

export const metadata: Metadata = { title: "Painel · Estok" };

const field = "min-h-11 rounded-lg border border-border-strong bg-surface-raised px-3 text-base";
const primary = "inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 font-semibold text-on-brand transition-colors hover:brightness-110";
const secondary = "inline-flex min-h-11 items-center justify-center rounded-lg border border-border-strong bg-surface-raised px-4 font-semibold transition-colors hover:bg-surface-sunken";

export default async function Home({ searchParams }: PageProps<"/">) {
  await requireUser();
  const { de, ate } = await searchParams;
  const period = parsePeriod({ de, ate }, todayInFortaleza());
  const { stock, period: totals } = await getDashboard(period);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Painel</h1>
          <p className="text-ink-muted">Vendas não canceladas de {formatDateBR(period.de)} a {formatDateBR(period.ate)}.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/estoque" className={secondary}>Cadastrar item</Link>
          <Link href="/vendas/nova" className={primary}>Nova venda</Link>
        </div>
      </header>

      <section aria-labelledby="periodo" className="flex flex-col gap-3">
        <h2 id="periodo" className="sr-only">Período</h2>
        <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface-raised p-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="de" className="text-sm font-semibold">De</label>
            <input id="de" name="de" type="date" required defaultValue={period.de} className={field} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="ate" className="text-sm font-semibold">Até</label>
            <input id="ate" name="ate" type="date" required defaultValue={period.ate} className={field} />
          </div>
          <button type="submit" className={primary}>Filtrar</button>
        </form>
        {period.error && <p role="alert" className="rounded-lg bg-danger-tint p-3 text-sm text-danger">{period.error}</p>}
        <PeriodMetrics period={totals} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <RevenueBreakdown period={totals} />
        <StockMetrics stock={stock} />
      </div>
    </main>
  );
}
