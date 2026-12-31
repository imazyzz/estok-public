import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasUser } from "@/features/auth/service";
import { getCurrentUser } from "@/features/auth/session";
import { registerAction } from "../actions";
import { AuthForm } from "../auth-form";
import { AuthShell } from "../auth-shell";

export const metadata: Metadata = { title: "Criar conta · Estok" };

export default async function RegisterPage() {
  // Ler a sessão torna a página dinâmica: o estado do cadastro nunca vai para o build.
  if (await getCurrentUser()) redirect("/");
  // Conta única: depois do primeiro usuário o cadastro fica fechado.
  if (await hasUser()) redirect("/login");
  return (
    <AuthShell title="Criar a conta" subtitle="Uma conta e uma loja por cadastro. O cadastro fecha depois da primeira conta.">
      <AuthForm action={registerAction} submitLabel="Criar conta" newPassword />
    </AuthShell>
  );
}
