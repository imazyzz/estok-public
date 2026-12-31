"use server";

import { redirect } from "next/navigation";
import { loginUser, registerUser, type AuthResult } from "@/features/auth/service";
import { destroySession } from "@/features/auth/session";
import { logger } from "@/lib/logger";

export type AuthFormState = { errors: Record<string, string>; email: string };

// A senha nunca volta para o formulário; só o e-mail digitado.
async function run(formData: FormData, submit: (input: unknown) => Promise<AuthResult>): Promise<AuthFormState> {
  const email = typeof formData.get("email") === "string" ? (formData.get("email") as string) : "";
  const password = formData.get("password");
  try {
    const result = await submit({ email, password: typeof password === "string" ? password : undefined });
    if (!result.ok) return { errors: result.errors, email };
  } catch (error) {
    // Só o código do erro: nunca e-mail, senha nem payload.
    const cause = (error as { cause?: { code?: string } })?.cause ?? (error as { code?: string });
    logger.error({ code: cause?.code }, "Auth action failed");
    return { errors: { form: "Não foi possível concluir. Tente de novo." }, email };
  }
  redirect("/");
}

export async function loginAction(_prev: AuthFormState, formData: FormData) {
  return run(formData, loginUser);
}

export async function registerAction(_prev: AuthFormState, formData: FormData) {
  const email = formData.get("email");
  if (formData.get("password") !== formData.get("confirmPassword")) {
    return { errors: { confirmPassword: "As senhas não conferem." }, email: typeof email === "string" ? email : "" };
  }
  return run(formData, registerUser);
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
