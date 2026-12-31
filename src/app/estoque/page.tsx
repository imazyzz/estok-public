import type { Metadata } from "next";
import { requireUser } from "@/features/auth/session";
import { STATUSES, STATUS_LABELS } from "@/features/stock/constants";
import { countStockItems, LIST_LIMIT } from "@/features/stock/service";
import { searchStockTrace } from "@/features/stock/trace";
import { todayInFortaleza } from "@/lib/dates";
import { StockForm } from "./stock-form";
import { StockList } from "./stock-list";

export const metadata: Metadata = { title: "Estoque · Estok" };

// Consulta manual (captcha): só atalho, sem automação.
const RESTRICTION_CHECK_URL = "https://www.consultaserialaparelho.com.br/public-web/homeSiga?token=20260618";

export default async function StockPage({ searchParams }: PageProps<"/estoque">) {
  await requireUser();
  const { q, status: s } = await searchParams;
  const query = typeof q === "string" ? q : undefined;
  const status = STATUSES.find((v) => v === s); // valor desconhecido = todos
  const [items, total] = await Promise.all([searchStockTrace(query, status), countStockItems(query, status)]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-8 p-4 md:max-w-2xl">
      <h1 className="text-2xl font-semibold">Estoque</h1>
      <section aria-labelledby="busca" className="flex flex-col gap-3">
        <h2 id="busca" className="sr-only">Busca no estoque</h2>
        <form role="search" className="flex flex-wrap gap-2">
          <label htmlFor="q" className="sr-only">Buscar por IMEI, S/N, descrição ou categoria</label>
          <input id="q" name="q" type="search" defaultValue={query} maxLength={40} placeholder="IMEI, S/N, descrição ou categoria" autoComplete="off"
            className="min-h-11 w-full min-w-0 flex-[1_1_100%] rounded-lg border border-border-strong bg-surface-raised px-3 text-base" />
          <label htmlFor="status" className="sr-only">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""} className="min-h-11 min-w-0 flex-1 rounded-lg border border-border-strong bg-surface-raised px-3 text-base">
            <option value="">Todos os status</option>
            {STATUSES.map((v) => <option key={v} value={v}>{STATUS_LABELS[v]}</option>)}
          </select>
          <button type="submit" className="min-h-11 rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">Buscar</button>
        </form>
        <StockList items={items} query={query?.trim()} filtered={Boolean(status)} />
        {total > LIST_LIMIT && <p role="status" className="text-sm text-ink-muted">Mostrando {items.length} de {total}. Refine a busca para ver os demais.</p>}
        <a href="#novo" className="inline-flex min-h-11 items-center underline">Cadastrar item</a>
        <a href={RESTRICTION_CHECK_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">
          Consultar restrição do aparelho (abre em nova aba)
        </a>
      </section>
      <section aria-labelledby="novo" className="flex flex-col gap-3">
        <h2 id="novo" className="text-xl font-semibold">Cadastrar item</h2>
        <StockForm today={todayInFortaleza()} />
      </section>
    </main>
  );
}
