import { MAX_FEE_BPS } from "./constants";

export const sumCents = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Total da venda = soma das linhas − desconto (tudo em centavos inteiros). */
export const saleTotalCents = (lineCents: number[], discountCents: number) => sumCents(lineCents) - discountCents;

/**
 * Custo congelado da linha = aquisição unitária × k + custos extras ainda não rateados × k / estoque antes da venda,
 * arredondado para cima na metade (inteiros). Vender o restante inteiro (k = estoque) leva todos os extras restantes.
 */
export const lineCostCents = (unitCents: number, k: number, extrasLeftCents: number, quantityBefore: number) =>
  unitCents * k + Math.floor((2 * extrasLeftCents * k + quantityBefore) / (2 * quantityBefore));

/** Taxa em centavos = valor × bps / 10.000, arredondada para cima na metade (inteiros; nunca passa do valor com bps ≤ 2000). */
export const feeCents = (amountCents: number, feeBps: number) => Math.floor((amountCents * feeBps + 5000) / 10_000);

/** Valor líquido da venda = total bruto − taxas de cartão. */
export const netCents = (totalCents: number, feesCents: number[]) => totalCents - sumCents(feesCents);

/** "2,5" | "3.25" | "" -> bps (250, 325, 0). Null se negativo, acima de 20% ou com mais de 2 casas. */
export function parseFeeBps(input: string): number | null {
  const text = input.trim().replace(/%$/, "").trim();
  if (text === "") return 0;
  const m = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(text);
  if (!m) return null;
  const bps = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return bps <= MAX_FEE_BPS ? bps : null;
}

/** 250 -> "2,5%"; 2000 -> "20%". */
export const formatFeeBps = (bps: number) => `${Math.floor(bps / 100)}${bps % 100 ? `,${String(bps % 100).padStart(2, "0").replace(/0$/, "")}` : ""}%`;

const daysInMonth = (year: number, month: number) =>
  month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/** Fim da garantia = data da venda + dias (AAAA-MM-DD), no calendário civil, sem passar por Date. Com 0 dias, é a própria data da venda. */
export function warrantyEndsOn(soldOn: string, warrantyDays: number): string {
  let [y, m, d] = soldOn.split("-").map(Number);
  d += warrantyDays;
  while (d > daysInMonth(y, m)) {
    d -= daysInMonth(y, m);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
