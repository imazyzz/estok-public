import { describe, expect, it } from "vitest";
import { createClientSchema, searchPatterns } from "./schema";
import { fieldErrors } from "@/features/stock/schema";

const ok = { name: "  Maria  da Silva ", phone: "(85) 98765-4321", cpf: "529.982.247-25" };
const errors = (v: unknown) => {
  const r = createClientSchema.safeParse(v);
  return r.success ? null : fieldErrors(r.error);
};

describe("createClientSchema", () => {
  it("normaliza nome, telefone e CPF", () => {
    expect(createClientSchema.parse(ok)).toEqual({ name: "Maria  da Silva", phone: "85987654321", cpf: "52998224725" });
  });

  it.each([undefined, "", "   "])("CPF %j é opcional", (cpf) => {
    expect(createClientSchema.parse({ ...ok, cpf })).toEqual({ name: "Maria  da Silva", phone: "85987654321" });
  });

  it("CPF inválido vira erro de campo", () => {
    expect(errors({ ...ok, cpf: "529.982.247-24" })).toEqual({ cpf: "CPF inválido. Confira os 11 dígitos." });
    expect(errors({ ...ok, cpf: "1".repeat(15) })).toEqual({ cpf: "CPF inválido." });
  });

  it("telefone ausente e inválido têm mensagens distintas", () => {
    expect(errors({ ...ok, phone: "  " })).toEqual({ phone: "Informe o telefone." });
    expect(errors({ ...ok, phone: "12345" })?.phone).toMatch(/^Telefone inválido/);
  });

  it("nome: 120 caracteres passa, 121 e vazio não", () => {
    expect(errors({ ...ok, name: "a".repeat(120) })).toBeNull();
    expect(errors({ ...ok, name: "a".repeat(121) })).toEqual({ name: "Use até 120 caracteres." });
    expect(errors({ ...ok, name: "   " })).toEqual({ name: "Informe o nome." });
    expect(errors({ phone: ok.phone })).toEqual({ name: "Informe o nome." });
  });

  it("nome com caractere de controle e telefone longo demais são recusados", () => {
    expect(errors({ ...ok, name: "Ma\nria" })).toEqual({ name: "Nome com caracteres inválidos." });
    expect(errors({ ...ok, phone: "(85) 98765-4321".padEnd(21, " 1") })?.phone).toMatch(/^Telefone inválido/);
  });

  it("reporta todos os campos inválidos de uma vez", () => {
    expect(Object.keys(errors({ name: "", phone: "1", cpf: "2" })!).sort()).toEqual(["cpf", "name", "phone"]);
  });
});

describe("searchPatterns", () => {
  it("nome sempre; telefone só se o termo parece telefone", () => {
    expect(searchPatterns("joão")).toEqual({ name: "%joão%" });
    expect(searchPatterns("(85) 9876")).toEqual({ name: "%(85) 9876%", phone: "%859876%" });
    expect(searchPatterns("Ana 2")).toEqual({ name: "%Ana 2%" });
  });

  it("escapa curingas do LIKE", () => {
    expect(searchPatterns("100%_\\").name).toBe("%100\\%\\_\\\\%");
  });
});
