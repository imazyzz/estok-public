import Link from "next/link";
import type { ClientView } from "@/features/clientes/service";
import { formatPhone } from "@/features/clientes/validators";

export function ClientList({ clients, query }: { clients: ClientView[]; query?: string }) {
  if (clients.length === 0) {
    return (
      <p className="text-ink-muted">
        {query ? <>Nenhum resultado para “{query}”. <Link href="/clientes" className="underline">Limpar busca</Link></> : "Nenhum cliente cadastrado ainda."}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {clients.map((c) => (
        <li key={c.id} className="rounded-lg border border-border">
          <Link href={`/clientes/${c.id}`} className="block rounded-lg p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
            <h3 className="font-medium">{c.name}</h3>
            <p className="text-sm text-ink-muted">{formatPhone(c.phone)}{c.cpfMasked && ` · CPF ${c.cpfMasked}`}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
