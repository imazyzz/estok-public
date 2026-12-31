import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasUser } from "@/features/auth/service";
import { getCurrentUser } from "@/features/auth/session";
import { loginAction } from "../actions";
import { AuthForm } from "../auth-form";
import { AuthShell } from "../auth-shell";

export const metadata: Metadata = { title: "Entrar · Estok" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const canRegister = !(await hasUser());
  return (
    <AuthShell title="Entrar" subtitle="Acesse o estoque, as vendas e o lucro da sua loja."
      footer={canRegister && <p className="text-ink-muted">Ainda não tem conta? <Link href="/cadastro" className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">Criar a conta</Link></p>}>
      <AuthForm action={loginAction} submitLabel="Entrar" />
    </AuthShell>
  );
}
