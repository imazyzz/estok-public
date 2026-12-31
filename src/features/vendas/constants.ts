export const PAYMENT_METHODS = ["pix", "cash", "debit", "credit", "trade_in"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = { pix: "Pix", cash: "Dinheiro", debit: "Débito", credit: "Crédito", trade_in: "Troca" };

export const MAX_INSTALLMENTS = 12;
export const MAX_PAYMENTS = 6;
export const MAX_ITEMS = 50;
export const MAX_WARRANTY_DAYS = 1825;
// Cabe em `integer` do Postgres (50 itens de R$ 1.000.000,00 estourariam).
export const MAX_SALE_CENTS = 1_000_000_000;
// Taxa de cartão digitada por forma (débito/crédito), em pontos-base (1 bps = 0,01%).
export const MAX_FEE_BPS = 2000;
