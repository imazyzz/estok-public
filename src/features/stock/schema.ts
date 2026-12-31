import { z } from "zod";
import { isIsoDate, todayInFortaleza } from "@/lib/dates";
import { parseBRL } from "@/lib/money";
import { CONDITIONS } from "./constants";

// Entrada vem de formulário (tudo string). Campos de dinheiro saem em centavos.
export const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);

const text = (label: string, max: number) =>
  z.string({ error: `Informe ${label}.` }).trim().min(1, `Informe ${label}.`).max(max, `Use até ${max} caracteres.`);

export const money = (label: string) =>
  z.string({ error: `${label}: informe um valor.` }).refine((v) => parseBRL(v) !== null, `${label}: valor inválido (ex.: 1.234,56; máx. R$ 1.000.000,00).`)
    .transform((v) => parseBRL(v)!);

export const optionalMoney = (label: string) => z.preprocess((v) => blankToUndefined(v) ?? "0", money(label));

export const imeiSchema = z.string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .refine((v) => /^\d{15}$/.test(v), "IMEI deve ter 15 dígitos.");

export const serialNumberSchema = z.string().trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{2,39}$/, "S/N: 3 a 40 caracteres (letras, números, . _ / -).")
  .toUpperCase(); // regex ASCII antes: toUpperCase Unicode mudaria "ß" em "SS"

const base = {
  description: text("a descrição", 120),
  category: text("a categoria", 60),
  condition: z.enum(CONDITIONS, "Escolha a condição."),
  acquisitionCost: money("Custo de aquisição"),
  intendedPrice: money("Preço de venda"),
  supplier: text("o fornecedor/procedência", 120),
  enteredOn: z.string({ error: "Informe a data." }).refine(isIsoDate, "Data inválida.").refine((v) => v <= todayInFortaleza(), "Data não pode ser futura."),
  freight: optionalMoney("Frete"),
  repair: optionalMoney("Reparo"),
  part: optionalMoney("Peça"),
  fee: optionalMoney("Taxa"),
};

const serialized = z.object({
  kind: z.literal("serialized"),
  ...base,
  imei: z.preprocess(blankToUndefined, imeiSchema.optional()),
  serialNumber: z.preprocess(blankToUndefined, serialNumberSchema.optional()),
})
  .refine((v) => v.imei || v.serialNumber, { path: ["imei"], message: "Informe o IMEI ou o S/N." })
  // IMEI e S/N têm UNIQUE separados; 15 dígitos no S/N deixaria o mesmo número passar por dois campos.
  .refine((v) => !v.serialNumber || !/^\d{15}$/.test(v.serialNumber), { path: ["serialNumber"], message: "S/N com 15 dígitos é um IMEI: use o campo IMEI." });

const byQuantity = z.object({
  kind: z.literal("quantity"),
  ...base,
  quantity: z.string({ error: "Informe a quantidade." }).trim().regex(/^\d{1,5}$/, "Quantidade inválida.").transform(Number)
    .refine((n) => n >= 1 && n <= 10_000, "Quantidade deve ficar entre 1 e 10.000."),
});

export const createStockItemSchema = z.discriminatedUnion("kind", [serialized, byQuantity], { error: "Escolha o tipo do item." });
export type CreateStockItem = z.output<typeof createStockItemSchema>;

export const searchQuerySchema = z.string().trim().max(40);

/** Erros do Zod -> { "campo": "mensagem" }, primeira mensagem por campo. */
/** Padrões ILIKE da busca; sem ramo de IMEI quando o termo só tem espaços/hífens. */
export function searchPatterns(term: string): { imei?: string; serial: string } {
  const like = (t: string) => `%${t.replace(/[\\%_]/g, "\\$&")}%`;
  const digits = term.replace(/[\s-]/g, "");
  return { ...(digits ? { imei: like(digits) } : {}), serial: like(term) };
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[issue.path.join(".") || "form"] ??= issue.message;
  return out;
}
