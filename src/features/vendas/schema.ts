import { z } from "zod";
import type { Condition } from "@/features/stock/constants";
import { blankToUndefined, createStockItemSchema, money, optionalMoney } from "@/features/stock/schema";
import { isIsoDate, todayInFortaleza } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { feeCents, parseFeeBps, saleTotalCents, sumCents } from "./calc";
import { MAX_INSTALLMENTS, MAX_ITEMS, MAX_PAYMENTS, MAX_SALE_CENTS, MAX_WARRANTY_DAYS, PAYMENT_METHODS } from "./constants";

// Entrada vem de formulário (tudo string). Dinheiro sai em centavos.
const positiveMoney = (label: string) => money(label).refine((v) => v > 0, `${label}: informe um valor maior que zero.`);

const quantity = z.preprocess((v) => blankToUndefined(v) ?? "1", z.string().trim().regex(/^\d{1,5}$/, "Quantidade inválida.").transform(Number)
  .refine((n) => n >= 1 && n <= 10_000, "Quantidade deve ficar entre 1 e 10.000."));
// `price` é o total da linha (preço unitário × quantidade).
const item = z.object({ stockItemId: z.uuid("Item inválido."), quantity, price: positiveMoney("Preço") });

const opt = z.string().optional();
const payment = z.object({
  row: opt, // posição no formulário, só para ligar o erro ao campo
  method: z.enum(PAYMENT_METHODS, "Escolha a forma de pagamento."),
  installments: opt,
  fee: opt,
  amount: positiveMoney("Valor"),
  tradeDescription: opt, tradeCategory: opt, tradeCondition: opt, tradeImei: opt, tradeSerialNumber: opt, tradeIntendedPrice: opt,
}).transform((p, ctx) => {
  const issue = (path: string, message: string) => { ctx.addIssue({ code: "custom", path: [path], message }); return z.NEVER; };
  const out = { method: p.method, amount: p.amount, installments: null as number | null, feeBps: 0, trade: null as TradeItem | null };
  if (p.method === "trade_in") {
    // Mesmas regras do cadastro de estoque; fornecedor e data reais entram no service (nome do cliente, data da venda).
    const r = createStockItemSchema.safeParse({
      kind: "serialized", description: p.tradeDescription, category: p.tradeCategory, condition: p.tradeCondition, acquisitionCost: "0",
      intendedPrice: p.tradeIntendedPrice, imei: p.tradeImei, serialNumber: p.tradeSerialNumber, supplier: "Troca", enteredOn: todayInFortaleza(),
    });
    if (!r.success) {
      for (const i of r.error.issues) ctx.addIssue({ code: "custom", path: [TRADE_PATHS[String(i.path[0])] ?? "tradeDescription"], message: i.message });
      return z.NEVER;
    }
    const d = r.data as Extract<typeof r.data, { kind: "serialized" }>;
    return { ...out, trade: { description: d.description, category: d.category, condition: d.condition, imei: d.imei, serialNumber: d.serialNumber, intendedPrice: d.intendedPrice } };
  }
  if (p.method === "debit" || p.method === "credit") {
    const bps = parseFeeBps(p.fee ?? "");
    if (bps === null) return issue("fee", "Taxa: de 0 a 20%, até 2 casas decimais.");
    out.feeBps = bps;
  }
  if (p.method !== "credit") return out;
  const text = p.installments?.trim() ?? "";
  const n = Number(text);
  if (!/^\d{1,2}$/.test(text) || n < 1 || n > MAX_INSTALLMENTS) return issue("installments", `Parcelas: de 1 a ${MAX_INSTALLMENTS}.`);
  return { ...out, installments: n };
});
export type TradeItem = { description: string; category: string; condition: Condition; imei?: string; serialNumber?: string; intendedPrice: number };

const TRADE_PATHS: Record<string, string> = {
  description: "tradeDescription", category: "tradeCategory", condition: "tradeCondition", imei: "tradeImei",
  serialNumber: "tradeSerialNumber", intendedPrice: "tradeIntendedPrice",
};

export const createSaleSchema = z.object({
  clientId: z.preprocess(blankToUndefined, z.uuid("Cliente inválido.").optional()),
  soldOn: z.string({ error: "Informe a data." }).refine(isIsoDate, "Data inválida.").refine((v) => v <= todayInFortaleza(), "Data não pode ser futura."),
  warrantyDays: z.preprocess((v) => blankToUndefined(v) ?? "0", z.string().regex(/^\d{1,4}$/, "Garantia inválida.").transform(Number)
    .refine((n) => n <= MAX_WARRANTY_DAYS, `Garantia: até ${MAX_WARRANTY_DAYS} dias.`)),
  discount: optionalMoney("Desconto"),
  items: z.array(item, { error: "Selecione ao menos um item." }).min(1, "Selecione ao menos um item.").max(MAX_ITEMS, `Até ${MAX_ITEMS} itens por venda.`)
    .refine((list) => new Set(list.map((i) => i.stockItemId)).size === list.length, "Item repetido na venda."),
  payments: z.array(payment, { error: "Informe a forma de pagamento." }).min(1, "Informe ao menos uma forma de pagamento.").max(MAX_PAYMENTS, `Até ${MAX_PAYMENTS} formas de pagamento.`),
}).transform((v, ctx) => {
  const subtotal = sumCents(v.items.map((i) => i.price));
  const total = saleTotalCents(v.items.map((i) => i.price), v.discount);
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (v.discount >= subtotal) issue("discount", "Desconto deve ser menor que o subtotal.");
  else if (total > MAX_SALE_CENTS) issue("items", `Total acima de ${formatBRL(MAX_SALE_CENTS)}.`);
  else {
    const paid = sumCents(v.payments.map((p) => p.amount));
    if (paid !== total) issue("payments", `A soma dos pagamentos (${formatBRL(paid)}) deve ser igual ao total (${formatBRL(total)}).`);
    else return { ...v, totalCents: total, payments: v.payments.map((p) => ({ ...p, feeCents: feeCents(p.amount, p.feeBps) })) };
  }
  return z.NEVER;
});
export type CreateSale = z.output<typeof createSaleSchema>;

/** Valores planos do formulário -> entrada do schema. Itens: `item_<id>` + `qty_<id>` + `price_<id>`; pagamentos: `payMethod_<n>`, `payInstallments_<n>`, `payFee_<n>`, `payAmount_<n>` e `payTrade<Campo>_<n>` (troca). */
export function saleInputFromForm(v: Record<string, string>) {
  const items = Object.keys(v).filter((k) => k.startsWith("item_")).map((k) => k.slice(5)).map((id) => ({ stockItemId: id, quantity: v[`qty_${id}`], price: v[`price_${id}`] }));
  const rows = Object.keys(v).flatMap((k) => /^payAmount_(\d{1,2})$/.exec(k)?.[1] ?? []).sort((a, b) => Number(a) - Number(b));
  const payments = rows.map((r) => ({
    row: r, method: v[`payMethod_${r}`], installments: v[`payInstallments_${r}`], fee: v[`payFee_${r}`], amount: v[`payAmount_${r}`],
    ...Object.fromEntries(Object.values(TRADE_PATHS).map((f) => [f, v[`pay${cap(f)}_${r}`]])),
  }));
  return { clientId: v.clientId, soldOn: v.soldOn, warrantyDays: v.warrantyDays, discount: v.discount, items, payments };
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const PAYMENT_FIELDS: Record<string, string> = {
  method: "payMethod", installments: "payInstallments", fee: "payFee", amount: "payAmount",
  ...Object.fromEntries(Object.values(TRADE_PATHS).map((f) => [f, `pay${cap(f)}`])),
};

/** Erros por caminho do Zod (`items.0.price`) -> nome do campo no formulário (`price_<id>`). */
export function formErrors(errors: Record<string, string>, input: ReturnType<typeof saleInputFromForm>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, message] of Object.entries(errors)) {
    const m = /^(items|payments)\.(\d+)\.(\w+)$/.exec(path);
    let key = path;
    if (m && m[1] === "items") key = (m[3] === "price" || m[3] === "quantity") && input.items[+m[2]] ? `${m[3] === "price" ? "price" : "qty"}_${input.items[+m[2]].stockItemId}` : "items";
    else if (m && PAYMENT_FIELDS[m[3]] && input.payments[+m[2]]) key = `${PAYMENT_FIELDS[m[3]]}_${input.payments[+m[2]].row}`;
    else if (m) key = "payments";
    out[key] ??= message;
  }
  return out;
}
