// Funções puras (sem server-only): usadas no Zod, no service e na UI.

const CPF_LENGTH = 11;

/** Dígitos verificadores do CPF; recusa sequências repetidas (111.111.111-11 passa na conta). */
export function isValidCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(digits[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]);
}

/** Aceita só dígitos, pontos, hífen e espaço comum (sem tab/quebra de linha); devolve os 11 dígitos ou null. */
export function normalizeCpf(input: string): string | null {
  if (!/^[\d.\- ]+$/.test(input)) return null;
  const digits = input.replace(/\D/g, "");
  return digits.length === CPF_LENGTH && isValidCpf(digits) ? digits : null;
}

// DDDs em uso no Brasil.
const DDD = /^(1[1-9]|2[12478]|3[1-5789]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])/;

/**
 * Telefone BR -> DDD + número (10 ou 11 dígitos). Aceita máscara, +55/55 e recusa o 0 de operadora.
 * Celular: 11 dígitos com 9 após o DDD. Fixo: 10 dígitos, número iniciado em 2–5 (10 dígitos iniciados em 6–9 são celular sem o 9 ou com dígito faltando: recusados).
 */
export function normalizePhone(input: string): string | null {
  if (!/^\+?[\d ().\-]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (input.trim().startsWith("+")) {
    if (!digits.startsWith("55")) return null;
    digits = digits.slice(2);
  } else if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  if (!DDD.test(digits)) return null;
  if (digits.length === 11) return digits[2] === "9" ? digits : null;
  return digits.length === 10 && /[2-5]/.test(digits[2]) ? digits : null;
}

/** 11987654321 -> (11) 98765-4321. */
export function formatPhone(digits: string): string {
  const cut = digits.length - 4;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, cut)}-${digits.slice(cut)}`;
}

/** 12345678909 -> ***.456.789-** (só os dígitos do meio ficam visíveis). */
export function maskCpf(digits: string): string {
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}
