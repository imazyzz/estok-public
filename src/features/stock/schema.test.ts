import { afterEach, describe, expect, it, vi } from "vitest";
import { createStockItemSchema, fieldErrors, searchPatterns } from "./schema";

afterEach(() => vi.useRealTimers());

const common = {
  description: "iPhone 13 128GB", category: "Celular", condition: "used", acquisitionCost: "2.500,00",
  intendedPrice: "3.200,00", supplier: "Maria (OLX)", enteredOn: "2026-01-10",
};
const serialized = { ...common, kind: "serialized" };
const errorsOf = (input: unknown) => {
  const r = createStockItemSchema.safeParse(input);
  return r.success ? {} : fieldErrors(r.error);
};

describe("item serializado", () => {
  it("exige IMEI ou S/N", () => {
    expect(errorsOf(serialized)).toHaveProperty("imei", "Informe o IMEI ou o S/N.");
    expect(errorsOf({ ...serialized, imei: "  ", serialNumber: "" })).toHaveProperty("imei");
  });

  it("aceita só IMEI, só S/N ou ambos, normalizados", () => {
    const imei = createStockItemSchema.parse({ ...serialized, imei: "35 6938-03 5643 809" });
    expect(imei).toMatchObject({ imei: "356938035643809", acquisitionCost: 250000, intendedPrice: 320000 });
    expect(createStockItemSchema.parse({ ...serialized, serialNumber: " f2lxk-9a/1 " })).toMatchObject({ serialNumber: "F2LXK-9A/1" });
    expect(createStockItemSchema.safeParse({ ...serialized, imei: "356938035643809", serialNumber: "ABC123" }).success).toBe(true);
  });

  it("rejeita IMEI e S/N mal formados", () => {
    expect(errorsOf({ ...serialized, imei: "12345" })).toHaveProperty("imei", "IMEI deve ter 15 dígitos.");
    expect(errorsOf({ ...serialized, imei: "3569380356438091" })).toHaveProperty("imei"); // 16 dígitos
    expect(errorsOf({ ...serialized, serialNumber: "AB" })).toHaveProperty("serialNumber"); // 2 < 3
    expect(errorsOf({ ...serialized, serialNumber: "ABC" })).toEqual({});
    expect(errorsOf({ ...serialized, serialNumber: "A".repeat(40) })).toEqual({});
    expect(errorsOf({ ...serialized, serialNumber: "A".repeat(41) })).toHaveProperty("serialNumber");
    expect(errorsOf({ ...serialized, imei: "35693803564380A" })).toHaveProperty("imei");
    expect(errorsOf({ ...serialized, serialNumber: "A!" })).toHaveProperty("serialNumber");
  });
});

describe("item por quantidade", () => {
  it("registra quantidade e ignora IMEI/S/N", () => {
    const r = createStockItemSchema.parse({ ...common, kind: "quantity", quantity: "10", acquisitionCost: "19,99", imei: "356938035643809" });
    expect(r).toMatchObject({ kind: "quantity", quantity: 10, acquisitionCost: 1999 });
    expect(r).not.toHaveProperty("imei");
  });

  it("rejeita quantidade inválida", () => {
    expect(createStockItemSchema.parse({ ...common, kind: "quantity", quantity: "10000" })).toMatchObject({ quantity: 10000 });
    expect(createStockItemSchema.parse({ ...common, kind: "quantity", quantity: "1" })).toMatchObject({ quantity: 1 });
    for (const quantity of ["0", "-1", "1,5", "", "10001"]) expect(errorsOf({ ...common, kind: "quantity", quantity })).toHaveProperty("quantity");
  });
});

describe("campos comuns", () => {
  it("custos extras são opcionais e viram centavos", () => {
    const r = createStockItemSchema.parse({ ...serialized, imei: "356938035643809", freight: "15,00", repair: "" });
    expect(r).toMatchObject({ freight: 1500, repair: 0, part: 0, fee: 0 });
  });

  it("valida dinheiro, tipo, condição e data", () => {
    const errors = errorsOf({ ...serialized, imei: "356938035643809", acquisitionCost: "12.5", condition: "x", enteredOn: "2999-01-01", description: " " });
    expect(Object.keys(errors).sort()).toEqual(["acquisitionCost", "condition", "description", "enteredOn"]);
    expect(errorsOf({ ...common, kind: "other" })).toHaveProperty("kind");
  });
});

describe("colisão entre IMEI e S/N", () => {
  it("rejeita S/N com 15 dígitos (seria um IMEI) e S/N igual ao IMEI", () => {
    expect(errorsOf({ ...serialized, serialNumber: "356938035643809" })).toHaveProperty("serialNumber");
    expect(errorsOf({ ...serialized, imei: "356938035643809", serialNumber: "356938035643809" })).toHaveProperty("serialNumber");
  });

  it("não deixa o upper Unicode alterar o S/N", () => {
    expect(errorsOf({ ...serialized, serialNumber: "ß12" })).toHaveProperty("serialNumber");
  });
});

describe("data de entrada", () => {
  it("aceita hoje em Fortaleza e rejeita amanhã, mesmo com UTC já no dia seguinte", () => {
    vi.useFakeTimers({ now: new Date("2026-10-17T02:30:00Z") }); // 16/10 23:30 em Fortaleza
    const input = { ...serialized, imei: "356938035643809" };
    expect(errorsOf({ ...input, enteredOn: "2026-10-16" })).toEqual({});
    expect(errorsOf({ ...input, enteredOn: "2026-10-17" })).toHaveProperty("enteredOn");
    expect(errorsOf({ ...input, enteredOn: "2026-02-30" })).toHaveProperty("enteredOn");
  });
});

describe("campos ausentes e espaços", () => {
  it("campo ausente dá mensagem em português", () => {
    expect(errorsOf({ ...common, kind: "quantity", quantity: "1", acquisitionCost: undefined })).toEqual({ acquisitionCost: "Custo de aquisição: informe um valor." });
  });

  it("quantidade ignora espaços nas pontas", () => {
    expect(createStockItemSchema.parse({ ...common, kind: "quantity", quantity: " 10 " })).toMatchObject({ quantity: 10 });
  });
});

describe("searchPatterns", () => {
  it("escapa curingas do ILIKE e normaliza o termo do IMEI", () => {
    expect(searchPatterns("50%_a\\")).toEqual({ imei: "%50\\%\\_a\\\\%", serial: "%50\\%\\_a\\\\%" });
    expect(searchPatterns("356 938-0")).toEqual({ imei: "%3569380%", serial: "%356 938-0%" });
  });

  it("termo só com espaços/hífens não busca IMEI", () => {
    expect(searchPatterns("-")).toEqual({ serial: "%-%" });
  });
});
