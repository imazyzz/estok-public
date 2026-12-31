// Dinheiro sempre em centavos inteiros; reais só existem na entrada e na exibição.
export const MAX_CENTS = 100_000_000; // R$ 1.000.000,00 por valor; cabe em `integer` do Postgres.

const BRL_INPUT = /^([1-9]\d{0,2}(?:\.\d{3})+|0|[1-9]\d*)(?:,(\d{1,2}))?$/;
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** "1.234,56" | "R$ 12" | "0,5" -> centavos. Devolve null se inválido, negativo ou acima de MAX_CENTS. */
export function parseBRL(input: string): number | null {
  const match = BRL_INPUT.exec(input.trim().replace(/^R\$\s*/, ""));
  if (!match) return null;
  const reais = Number(match[1].replaceAll(".", ""));
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  const total = reais * 100 + cents;
  return total <= MAX_CENTS ? total : null;
}

export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}
