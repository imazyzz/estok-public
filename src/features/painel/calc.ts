import { isIsoDate } from "@/lib/dates";

export const MAX_SPAN_DAYS = 366;
export const PERIOD_ERROR = "Período inválido: use datas reais, início até o fim, em no máximo 366 dias. Mostrando o mês atual.";

export type Period = { de: string; ate: string; error?: string };

const utcDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

/** Mês corrente até hoje (AAAA-MM-DD). */
export const defaultPeriod = (today: string): Period => ({ de: `${today.slice(0, 7)}-01`, ate: today });

/** Sem `de`/`ate` -> mês atual; inválido -> mês atual + mensagem. Um dia de início e fim conta como 1 dia. */
export function parsePeriod(raw: { de?: unknown; ate?: unknown }, today: string): Period {
  const { de, ate } = raw;
  if (de === undefined && ate === undefined) return defaultPeriod(today);
  const ok = typeof de === "string" && typeof ate === "string" && isIsoDate(de) && isIsoDate(ate)
    && de <= ate && utcDay(ate) - utcDay(de) + 1 <= MAX_SPAN_DAYS;
  return ok ? { de, ate } : { ...defaultPeriod(today), error: PERIOD_ERROR };
}

/** Faturamento / vendas em centavos inteiros, metade para cima; null sem vendas. */
export function averageTicketCents(revenueCents: number, count: number): number | null {
  return count > 0 ? Math.floor((2 * revenueCents + count) / (2 * count)) : null;
}

/** Líquido = faturamento − taxas; lucro bruto = líquido − custo congelado dos itens. */
export function periodTotals(t: { revenueCents: number; feesCents: number; costCents: number }) {
  const netCents = t.revenueCents - t.feesCents;
  return { netCents, grossProfitCents: netCents - t.costCents };
}

/** Parte / todo em pontos-base (1% = 100), metade para +∞; null quando o todo não é positivo. Nunca devolve -0. */
export function shareBasisPoints(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part * 10_000) / whole) + 0 : null;
}
