import { describe, expect, it } from "vitest";
import { fieldErrors } from "@/features/stock/schema";
import { createSaleSchema, formErrors, saleInputFromForm } from "./schema";

const A = "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f";
const B = "1c1f5b4f-2c2d-4d2f-9e2b-3a4c5d6e7f80";
const base = {
  soldOn: "2026-01-10", warrantyDays: "90", discount: "100,00",
  items: [{ stockItemId: A, price: "3.000,00" }, { stockItemId: B, price: "500,00" }],
  payments: [{ method: "pix", amount: "2.400,00" }, { method: "credit", installments: "3", amount: "1.000,00" }],
};
const errorsOf = (input: unknown) => { const r = createSaleSchema.safeParse(input); return r.success ? null : fieldErrors(r.error); };

describe("createSaleSchema", () => {
  it("fecha quando a soma dos pagamentos iguala o total, tudo em centavos", () => {
    const r = createSaleSchema.parse(base);
    expect(r.totalCents).toBe(340_000);
    expect(r.payments).toEqual([
      { method: "pix", amount: 240_000, installments: null, feeBps: 0, trade: null, feeCents: 0 },
      { method: "credit", amount: 100_000, installments: 3, feeBps: 0, trade: null, feeCents: 0 },
    ]);
    expect(r.discount).toBe(10_000);
  });

  it("recusa soma diferente do total, para mais ou para menos, com os dois valores", () => {
    for (const amount of ["999,99", "1.000,01"]) {
      const errors = errorsOf({ ...base, payments: [base.payments[0], { ...base.payments[1], amount }] });
      expect(errors?.payments).toMatch(/soma dos pagamentos .* igual ao total/);
    }
  });

  it("exige item, pagamento, data válida e não futura", () => {
    expect(errorsOf({ ...base, items: [] })?.items).toBe("Selecione ao menos um item.");
    expect(errorsOf({ ...base, payments: [] })?.payments).toBe("Informe ao menos uma forma de pagamento.");
    expect(errorsOf({ ...base, soldOn: "2999-01-01" })?.soldOn).toBe("Data não pode ser futura.");
    expect(errorsOf({ ...base, soldOn: "2026-02-30" })?.soldOn).toBe("Data inválida.");
  });

  it("recusa item repetido, preço zero, valor com ponto decimal e desconto que zera a venda", () => {
    expect(errorsOf({ ...base, items: [base.items[0], base.items[0]] })?.items).toBe("Item repetido na venda.");
    expect(errorsOf({ ...base, items: [{ stockItemId: A, price: "0" }, base.items[1]] })?.["items.0.price"]).toMatch(/maior que zero/);
    expect(errorsOf({ ...base, payments: [{ method: "pix", amount: "10.5" }] })?.["payments.0.amount"]).toMatch(/inválido/);
    expect(errorsOf({ ...base, discount: "3.500,00" })?.discount).toMatch(/menor que o subtotal/);
  });

  it("parcelas só valem no crédito (1 a 12) e são ignoradas nas demais formas", () => {
    expect(errorsOf({ ...base, payments: [base.payments[0], { ...base.payments[1], installments: "13" }] })?.["payments.1.installments"]).toMatch(/1 a 12/);
    expect(errorsOf({ ...base, payments: [base.payments[0], { ...base.payments[1], installments: undefined }] })?.["payments.1.installments"]).toMatch(/1 a 12/);
    const ok = createSaleSchema.parse({ ...base, payments: [{ method: "pix", installments: "5", amount: "3.400,00" }] });
    expect(ok.payments[0].installments).toBeNull();
  });

  it("garantia opcional (0) e limitada", () => {
    expect(createSaleSchema.parse({ ...base, warrantyDays: "" }).warrantyDays).toBe(0);
    expect(errorsOf({ ...base, warrantyDays: "9999" })?.warrantyDays).toMatch(/até 1825/);
  });

  it("cliente é opcional, mas precisa ser UUID", () => {
    expect(createSaleSchema.parse({ ...base, clientId: "" }).clientId).toBeUndefined();
    expect(errorsOf({ ...base, clientId: "abc" })?.clientId).toBe("Cliente inválido.");
  });
});

describe("taxa de cartão e troca", () => {
  const trade = { method: "trade_in", amount: "1.000,00", tradeDescription: "iPhone 11", tradeCategory: "Celular", tradeCondition: "used", tradeImei: "350000000000001", tradeIntendedPrice: "1.200,00" };
  const card = { method: "credit", installments: "3", fee: "2,5", amount: "2.400,00" };
  const withPays = (...payments: object[]) => ({ ...base, discount: "100,00", payments });

  it("calcula taxa só em débito/crédito e ignora em outras formas", () => {
    const r = createSaleSchema.parse(withPays(card, { method: "pix", fee: "5", amount: "1.000,00" }));
    expect(r.payments.map((p) => [p.feeBps, p.feeCents])).toEqual([[250, 6_000], [0, 0]]);
  });

  it("recusa taxa fora de 0–20% ou com mais de 2 casas", () => {
    expect(errorsOf(withPays({ ...card, fee: "21" }, { method: "pix", amount: "1.000,00" }))?.["payments.0.fee"]).toMatch(/0 a 20%/);
    expect(errorsOf(withPays({ ...card, fee: "1,234" }, { method: "pix", amount: "1.000,00" }))?.["payments.0.fee"]).toMatch(/0 a 20%/);
  });

  it("troca: valida o item recebido como no estoque e guarda o crédito", () => {
    const r = createSaleSchema.parse(withPays({ method: "pix", amount: "2.400,00" }, trade));
    expect(r.payments[1]).toMatchObject({ method: "trade_in", amount: 100_000, installments: null, feeBps: 0, trade: { description: "iPhone 11", imei: "350000000000001", intendedPrice: 120_000 } });
  });

  it("troca exige IMEI ou S/N, descrição e preço pretendido, com erro por campo", () => {
    const errors = errorsOf(withPays({ method: "pix", amount: "2.400,00" }, { ...trade, tradeImei: "", tradeDescription: "", tradeIntendedPrice: "" }));
    expect(errors).toMatchObject({ "payments.1.tradeImei": expect.any(String), "payments.1.tradeDescription": expect.any(String), "payments.1.tradeIntendedPrice": expect.any(String) });
    expect(errorsOf(withPays({ method: "pix", amount: "2.400,00" }, { ...trade, tradeImei: "123" }))?.["payments.1.tradeImei"]).toMatch(/15 dígitos/);
  });
});

describe("formulário <-> schema", () => {
  const values = { clientId: "", soldOn: "2026-01-10", [`item_${A}`]: "on", [`price_${A}`]: "10,00", payAmount_0: "5,00", payMethod_0: "pix", payAmount_2: "5,00", payMethod_2: "credit", payInstallments_2: "2" };

  it("monta itens e pagamentos a partir dos campos planos", () => {
    const input = saleInputFromForm(values);
    expect(input.items).toEqual([{ stockItemId: A, price: "10,00" }]);
    expect(input.payments.map((p) => p.row)).toEqual(["0", "2"]);
    expect(createSaleSchema.safeParse({ ...input, discount: "" }).success).toBe(true);
  });

  it("lê os campos de taxa e de troca e liga os erros a eles", () => {
    const input = saleInputFromForm({ ...values, payFee_0: "2", payTradeImei_2: "350000000000001", payTradeIntendedPrice_2: "9,00" });
    expect(input.payments[0].fee).toBe("2");
    expect(input.payments[1]).toMatchObject({ tradeImei: "350000000000001", tradeIntendedPrice: "9,00" });
    expect(formErrors({ "payments.0.fee": "a", "payments.1.tradeImei": "b", "payments.1.tradeIntendedPrice": "c" }, input))
      .toEqual({ payFee_0: "a", payTradeImei_2: "b", payTradeIntendedPrice_2: "c" });
  });

  it("liga o erro do Zod ao campo do formulário", () => {
    const input = saleInputFromForm(values);
    expect(formErrors({ "items.0.price": "x", "payments.1.amount": "y", "payments.1.installments": "z", payments: "w", discount: "d" }, input))
      .toEqual({ [`price_${A}`]: "x", payAmount_2: "y", payInstallments_2: "z", payments: "w", discount: "d" });
  });

  it("quantidade: padrão 1, lê qty_<id> e liga o erro ao campo", () => {
    expect(createSaleSchema.parse(base).items.map((i) => i.quantity)).toEqual([1, 1]);
    expect(createSaleSchema.parse({ ...base, items: [{ ...base.items[0], quantity: "5" }, base.items[1]]}).items[0].quantity).toBe(5);
    for (const quantity of ["0", "-1", "1,5", "10001", "abc"]) expect(errorsOf({ ...base, items: [{ ...base.items[0], quantity }, base.items[1]] })?.["items.0.quantity"]).toMatch(/Quantidade/);
    const input = saleInputFromForm({ [`item_${A}`]: "on", [`qty_${A}`]: "3", [`price_${A}`]: "1,00", payAmount_0: "1,00" });
    expect(input.items).toEqual([{ stockItemId: A, quantity: "3", price: "1,00" }]);
    expect(formErrors({ "items.0.quantity": "q" }, input)).toEqual({ [`qty_${A}`]: "q" });
  });
});
