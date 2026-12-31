import { describe, expect, it } from "vitest";
import { formatPhone, isValidCpf, maskCpf, normalizeCpf, normalizePhone } from "./validators";

describe("CPF", () => {
  it.each(["529.982.247-25", "52998224725", " 529 982 247-25 ", "111.444.777-35"])("aceita %j e normaliza", (v) => {
    expect(normalizeCpf(v)).toBe(v.replace(/\D/g, ""));
  });

  it.each([
    ["dígito verificador errado (último)", "529.982.247-24"],
    ["dígito verificador errado (penúltimo)", "529.982.247-35"],
    ["sequência repetida", "111.111.111-11"],
    ["zeros", "000.000.000-00"],
    ["10 dígitos", "5299822472"],
    ["12 dígitos", "529982247250"],
    ["letras", "529.982.247-2a"],
    ["tab no meio", "5299822472\t5"],
    ["vazio", ""],
  ])("recusa %s", (_, v) => expect(normalizeCpf(v)).toBeNull());

  it("resto 10 do cálculo vale dígito 0", () => {
    expect(isValidCpf("00007127103")).toBe(true);
    expect(isValidCpf("00007127113")).toBe(false);
  });

  it("máscara esconde primeiros 3 e últimos 2 dígitos", () => {
    expect(maskCpf("52998224725")).toBe("***.982.247-**");
    expect(maskCpf("52998224725")).not.toMatch(/529|25/);
  });
});

describe("telefone BR", () => {
  it.each([
    ["(85) 98765-4321", "85987654321"],
    ["85 98765-4321", "85987654321"],
    ["+55 (85) 98765-4321", "85987654321"],
    ["5585987654321", "85987654321"],
    ["(85) 3234-5678", "8532345678"],
    ["558532345678", "8532345678"],
    ["55987654321", "55987654321"], // DDD 55 (RS), não é prefixo do país
  ])("aceita %j -> %s", (input, out) => expect(normalizePhone(input)).toBe(out));

  it.each([
    ["celular de 11 dígitos sem 9", "85887654321"],
    ["DDD inexistente (10)", "1098765432"],
    ["DDD inexistente (20)", "20987654321"],
    ["zero de operadora", "085987654321"],
    ["9 dígitos (sem DDD)", "987654321"],
    ["12 dígitos sem país", "858987654321"],
    ["país diferente", "+1 85 98765-4321"],
    ["fixo iniciado em 0/1", "8512345678"],
    ["10 dígitos iniciados em 6–9 (celular com dígito faltando)", "8598765432"],
    ["tab no meio", "85\t987654321"],
    ["letras", "85 9876a5432"],
    ["vazio", ""],
  ])("recusa %s", (_, v) => expect(normalizePhone(v)).toBeNull());

  it("formata celular e fixo", () => {
    expect(formatPhone("85987654321")).toBe("(85) 98765-4321");
    expect(formatPhone("8532345678")).toBe("(85) 3234-5678");
  });
});
