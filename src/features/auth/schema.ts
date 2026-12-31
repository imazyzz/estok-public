import { z } from "zod";

export const MIN_PASSWORD = 10;
// Teto evita custo de hash arbitrário.
export const MAX_PASSWORD = 128;

export const emailSchema = z
  .string({ error: "Informe o e-mail." })
  .trim()
  .toLowerCase()
  .pipe(z.email("E-mail inválido.").max(254, "E-mail inválido."));

export const registerSchema = z.object({
  email: emailSchema,
  password: z
    .string({ error: "Informe a senha." })
    .min(MIN_PASSWORD, `A senha precisa de ao menos ${MIN_PASSWORD} caracteres.`)
    .max(MAX_PASSWORD, `Use até ${MAX_PASSWORD} caracteres.`),
});

// No login não se revelam regras de senha.
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: "Informe a senha." }).min(1, "Informe a senha.").max(MAX_PASSWORD, "E-mail ou senha incorretos."),
});
