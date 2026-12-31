import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/features/auth/session";
import { searchClients } from "@/features/clientes/service";
import { normalizeCpf } from "@/features/clientes/validators";
import { ClientForm } from "./client-form";
import { ClientList } from "./client-list";

export const metadata: Metadata = { title: "Clientes · Estok" };

export default async function ClientsPage({ searchParams }: PageProps<"/clientes">) {
  await requireUser();
  const { q, voltar } = await searchParams;
  const query = typeof q === "string" ? q : undefined;
  // CPF não é critério de busca e não deve ficar na URL/histórico: volta à lista limpa.
  if (query && normalizeCpf(query.trim())) redirect("/clientes");
  const clients = await searchClients(query);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-8 p-4 md:max-w-2xl">
      <h1 className="text-2xl font-semibold">Clientes</h1>
      <Link href="/estoque" className="inline-flex min-h-11 items-center underline">Estoque</Link>
      <section aria-labelledby="busca" className="flex flex-col gap-3">
        <h2 id="busca" className="sr-only">Busca por nome ou telefone</h2>
        <form role="search" className="flex gap-2">
          <label htmlFor="q" className="sr-only">Buscar por nome ou telefone</label>
          <input id="q" name="q" type="search" defaultValue={query} maxLength={40} placeholder="Buscar nome ou telefone" autoComplete="off"
            className="min-h-11 w-full rounded-lg border border-border-strong bg-surface-raised px-3 text-base" />
          <button type="submit" className="min-h-11 rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">Buscar</button>
        </form>
        <ClientList clients={clients} query={query?.trim()} />
        <a href="#novo" className="inline-flex min-h-11 items-center underline">Cadastrar cliente</a>
      </section>
      <section aria-labelledby="novo" className="flex flex-col gap-3">
        <h2 id="novo" className="text-xl font-semibold">Cadastrar cliente</h2>
        <ClientForm fromSale={voltar === "venda"} />
      </section>
    </main>
  );
}
